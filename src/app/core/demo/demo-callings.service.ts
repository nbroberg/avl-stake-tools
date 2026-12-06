import { Injectable, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Timestamp } from 'firebase/firestore';
import { BehaviorSubject, Observable, combineLatest, map } from 'rxjs';
import type {
  AdvanceStatusOptions,
  CallingsService,
  NewCallingWorkflowInput,
} from '../callings.service';
import { DATE_FIELD_BY_STATUS, getPreviousStatus, hasEnteredFinalizing, nextStatus } from '../calling-status';
import { AuthService } from '../auth.service';
import { callingStatusBeforeAnnouncement } from '../announcement';
import { callingVisibleToHighCouncil } from '../hc-visibility';
import { HC_QUORUM_REQUIRED } from '../quorum';
import { isHighCouncil } from '../roles';
import { highCouncilMaySetApart, isFullySustained, requiredUnitsFor } from '../sunday-visit';
import { unitLabel } from '../units';
import type {
  AppUser,
  CallingStatus,
  CallingStatusHistoryEntry,
  CallingWorkflow,
  HistoryEntryKind,
  ReleaseStatus,
} from '../../models/types';
import { demoHistory, demoWorkflows } from './demo-data';

/**
 * In-memory stand-in for CallingsService. Mutations mirror the real
 * service's semantics - same status/date fields, same audit-history
 * entries, same arrayUnion-style de-duplication on high council votes -
 * so advancing a workflow in demo mode exercises the same UI branches
 * a real one would. State lives for the life of the page.
 */
@Injectable()
export class DemoCallingsService
  implements
    Pick<
      CallingsService,
      | 'listWorkflows'
      | 'history'
      | 'create'
      | 'advanceStatus'
      | 'updateNotes'
      | 'deleteWorkflow'
      | 'rollbackStatus'
      | 'markUnitSustained'
      | 'unmarkUnitSustained'
      | 'markAllUnitsSustained'
      | 'undoMarkAllUnitsSustained'
      | 'sustainAndSetApart'
      | 'logSetApart'
      | 'assignSetApart'
      | 'undoSetApart'
      | 'recordInLcr'
      | 'undoRecordInLcr'
      | 'approveByHighCouncil'
      | 'withdrawHighCouncilApproval'
      | 'raiseHighCouncilConcern'
      | 'clearHighCouncilConcern'
    >
{
  private readonly workflows$ = new BehaviorSubject<CallingWorkflow[]>(demoWorkflows());
  private readonly histories = new Map<string, BehaviorSubject<CallingStatusHistoryEntry[]>>();

  constructor() {
    for (const w of this.workflows$.value) {
      this.histories.set(w.id, new BehaviorSubject(demoHistory(w)));
    }
  }

  /** Follows the demo role switcher, so the high council view hides what
   *  firestore.rules would hide from a real high councilor. */
  private readonly appUser$ = toObservable(inject(AuthService).appUser);

  listWorkflows(filters?: { unit?: string }): Observable<CallingWorkflow[]> {
    return combineLatest([this.workflows$, this.appUser$]).pipe(
      map(([all, user]) =>
        all
          .filter((w) => !isHighCouncil(user) || callingVisibleToHighCouncil(w, w.status))
          .filter((w) => !filters?.unit || w.unit === filters.unit),
      ),
    );
  }

  history(workflowId: string): Observable<CallingStatusHistoryEntry[]> {
    return this.historyFor(workflowId).asObservable();
  }

  private historyFor(workflowId: string): BehaviorSubject<CallingStatusHistoryEntry[]> {
    let subject = this.histories.get(workflowId);
    if (!subject) {
      subject = new BehaviorSubject<CallingStatusHistoryEntry[]>([]);
      this.histories.set(workflowId, subject);
    }
    return subject;
  }

  async create(input: NewCallingWorkflowInput, actor: AppUser): Promise<string> {
    const id = `demo-wf-${Date.now()}`;
    const now = Timestamp.now();
    const workflow: CallingWorkflow = {
      ...input,
      id,
      status: 'proposed',
      hcMaySetApart: input.workflowType === 'calling' && highCouncilMaySetApart(input.callingName),
      proposedDate: now,
      hcApprovalUids: [],
      hcConcernUids: [],
      hcRequired: HC_QUORUM_REQUIRED,
      createdBy: actor.firebaseUid,
      updatedBy: actor.firebaseUid,
      createdAt: now,
      updatedAt: now,
    };

    // The real list query is ordered by createdAt desc - newest first.
    this.workflows$.next([workflow, ...this.workflows$.value]);
    this.historyFor(id).next([
      {
        id: `${id}-h0`,
        status: 'proposed',
        changedBy: actor.firebaseUid,
        changedByName: actor.displayName,
        changedAt: now,
        note: 'Workflow created.',
      },
    ]);
    return id;
  }

  async advanceStatus(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'unit'>,
    newStatus: string,
    actor: AppUser,
    options: AdvanceStatusOptions = {},
  ): Promise<void> {
    const now = Timestamp.now();
    const dateField = DATE_FIELD_BY_STATUS[newStatus];
    const assignedTo = newStatus === 'interview_assigned' ? options.assignedTo?.trim() : undefined;
    const setApartBy = newStatus === 'set_apart' ? options.setApartBy?.trim() : undefined;
    const sustainsOwnUnit = newStatus === 'sustained' && !!workflow.unit;

    this.patch(workflow.id, (w) => ({
      ...w,
      status: newStatus as CallingWorkflow['status'],
      updatedBy: actor.firebaseUid,
      updatedAt: now,
      ...(dateField ? { [dateField]: now } : {}),
      ...(sustainsOwnUnit
        ? { sustainedInUnits: [...(w.sustainedInUnits ?? []), workflow.unit as string] }
        : {}),
      ...(assignedTo ? { assignedTo } : {}),
      ...(setApartBy ? { setApartBy } : {}),
    }));

    const noteParts: string[] = [];
    if (assignedTo) noteParts.push(`Assigned to ${assignedTo}.`);
    if (setApartBy) noteParts.push(`Set apart by ${setApartBy}.`);
    if (options.note?.trim()) noteParts.push(options.note.trim());
    const note = noteParts.join(' ');

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status: newStatus,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      ...(note ? { note } : {}),
    });
  }

  async updateNotes(workflowId: string, notes: string, actor: AppUser): Promise<void> {
    this.patch(workflowId, (w) => ({
      ...w,
      notes,
      updatedBy: actor.firebaseUid,
      updatedAt: Timestamp.now(),
    }));
  }

  async deleteWorkflow(workflowId: string): Promise<void> {
    this.workflows$.next(this.workflows$.value.filter((w) => w.id !== workflowId));
  }

  async rollbackStatus(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'callingName' | 'status'>,
    actor: AppUser,
    note?: string,
  ): Promise<void> {
    if (
      workflow.status === 'sustained' ||
      workflow.status === 'set_apart' ||
      workflow.status === 'recorded_in_lcr' ||
      workflow.status === 'complete'
    ) {
      return;
    }

    const previousStatus = getPreviousStatus(
      workflow.workflowType,
      workflow.status,
      workflow.callingName,
    );
    if (!previousStatus) return;
    const now = Timestamp.now();
    const dateField = DATE_FIELD_BY_STATUS[workflow.status];

    this.patch(workflow.id, (w) => {
      const next: CallingWorkflow = {
        ...w,
        status: previousStatus as CallingWorkflow['status'],
        updatedBy: actor.firebaseUid,
        updatedAt: now,
      };
      if (dateField) delete next[dateField];
      if (workflow.status === 'interview_assigned') delete next.assignedTo;
      if (workflow.status === 'announcement_approved') {
        delete next.announceOn;
        delete next.announcementBatchId;
      }
      return next;
    });

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status: previousStatus,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: note?.trim()
        ? `Rolled back by the stake presidency. ${note.trim()}`
        : 'Rolled back by the stake presidency.',
    });
  }

  async markUnitSustained(
    workflow: Pick<
      CallingWorkflow,
      | 'id'
      | 'workflowType'
      | 'unit'
      | 'sustainedInUnits'
      | 'sustainedByPresidencyUnits'
      | 'recordedDate'
      | 'setApartDate'
    >,
    unitNumber: string,
    actor: AppUser,
  ): Promise<void> {
    const now = Timestamp.now();
    const wasStarted = (workflow.sustainedInUnits ?? []).length > 0;
    const wasFullySustained = isFullySustained(workflow);
    const nowFullySustained = isFullySustained({
      ...workflow,
      sustainedInUnits: [...(workflow.sustainedInUnits ?? []), unitNumber],
    });
    const status = nextStatus(workflow.workflowType, {
      fullySustained: nowFullySustained,
      recorded: !!workflow.recordedDate,
      setApart: !!workflow.setApartDate,
    });

    this.patch(workflow.id, (w) => ({
      ...w,
      sustainedInUnits: [...new Set([...(w.sustainedInUnits ?? []), unitNumber])],
      sustainedByPresidencyUnits: (w.sustainedByPresidencyUnits ?? []).filter((u) => u !== unitNumber),
      status,
      ...(nowFullySustained && !wasFullySustained ? { sustainedDate: now } : {}),
      ...(status === 'complete' ? { completedDate: now } : {}),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    if (!wasStarted || (nowFullySustained && !wasFullySustained)) {
      const noteParts: string[] = [];
      if (!wasStarted) noteParts.push('Sustaining begun.');
      if (nowFullySustained && !wasFullySustained) noteParts.push('Sustained in every unit.');
      if (status === 'complete') noteParts.push('This closes the workflow.');
      this.appendHistory(workflow.id, {
        id: `${workflow.id}-h${Date.now()}`,
        status,
        changedBy: actor.firebaseUid,
        changedByName: actor.displayName,
        changedAt: now,
        note: noteParts.join(' '),
      });
    }
  }

  async unmarkUnitSustained(
    workflow: Pick<
      CallingWorkflow,
      'id' | 'workflowType' | 'unit' | 'sustainedInUnits' | 'recordedDate' | 'setApartDate'
    >,
    unitNumber: string,
    actor: AppUser,
  ): Promise<void> {
    const now = Timestamp.now();
    const remainingUnits = (workflow.sustainedInUnits ?? []).filter((u) => u !== unitNumber);
    const status = this.statusAfterRemovingUnits(workflow, remainingUnits);

    this.patch(workflow.id, (w) => ({
      ...w,
      sustainedInUnits: (w.sustainedInUnits ?? []).filter((u) => u !== unitNumber),
      sustainedByPresidencyUnits: (w.sustainedByPresidencyUnits ?? []).filter((u) => u !== unitNumber),
      status,
      ...(isFullySustained({ ...workflow, sustainedInUnits: remainingUnits })
        ? {}
        : { sustainedDate: undefined }),
      ...(status === 'complete' ? {} : { completedDate: undefined }),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));
  }

  async markAllUnitsSustained(
    workflow: Pick<
      CallingWorkflow,
      'id' | 'workflowType' | 'unit' | 'sustainedInUnits' | 'recordedDate' | 'setApartDate'
    >,
    actor: AppUser,
  ): Promise<string[]> {
    const done = new Set(workflow.sustainedInUnits ?? []);
    const missing = requiredUnitsFor(workflow).filter((u) => !done.has(u));
    if (missing.length === 0) return [];
    const now = Timestamp.now();
    const status = nextStatus(workflow.workflowType, {
      fullySustained: true,
      recorded: !!workflow.recordedDate,
      setApart: !!workflow.setApartDate,
    });

    this.patch(workflow.id, (w) => ({
      ...w,
      sustainedInUnits: [...new Set([...(w.sustainedInUnits ?? []), ...missing])],
      sustainedByPresidencyUnits: [...new Set([...(w.sustainedByPresidencyUnits ?? []), ...missing])],
      status,
      sustainedDate: now,
      ...(status === 'complete' ? { completedDate: now } : {}),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note:
        `Marked sustained by the Stake Presidency: ${missing.map(unitLabel).join(', ')}.` +
        (status === 'complete' ? ' This closes the workflow.' : ''),
    });
    return missing;
  }

  async undoMarkAllUnitsSustained(
    workflow: Pick<
      CallingWorkflow,
      | 'id'
      | 'workflowType'
      | 'unit'
      | 'sustainedInUnits'
      | 'sustainedByPresidencyUnits'
      | 'recordedDate'
      | 'setApartDate'
    >,
    actor: AppUser,
  ): Promise<void> {
    const marked = workflow.sustainedByPresidencyUnits ?? [];
    if (marked.length === 0) return;
    const now = Timestamp.now();
    const remainingUnits = (workflow.sustainedInUnits ?? []).filter((u) => !marked.includes(u));
    const status = this.statusAfterRemovingUnits(workflow, remainingUnits);

    this.patch(workflow.id, (w) => ({
      ...w,
      sustainedInUnits: (w.sustainedInUnits ?? []).filter((u) => !marked.includes(u)),
      sustainedByPresidencyUnits: (w.sustainedByPresidencyUnits ?? []).filter((u) => !marked.includes(u)),
      status,
      ...(isFullySustained({ ...workflow, sustainedInUnits: remainingUnits })
        ? {}
        : { sustainedDate: undefined }),
      ...(status === 'complete' ? {} : { completedDate: undefined }),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: `Undid the Stake Presidency's sustaining mark for: ${marked.map(unitLabel).join(', ')}.`,
    });
  }

  private statusAfterRemovingUnits(
    workflow: Pick<CallingWorkflow, 'workflowType' | 'unit' | 'recordedDate' | 'setApartDate'>,
    remainingUnits: string[],
  ): CallingStatus | ReleaseStatus {
    const nothingLeft = remainingUnits.length === 0 && !workflow.recordedDate && !workflow.setApartDate;
    if (nothingLeft) return 'announcement_approved';
    return nextStatus(workflow.workflowType, {
      fullySustained: isFullySustained({ ...workflow, sustainedInUnits: remainingUnits }),
      recorded: !!workflow.recordedDate,
      setApart: !!workflow.setApartDate,
    });
  }

  async sustainAndSetApart(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'unit' | 'sustainedInUnits' | 'recordedDate'>,
    unitNumber: string | undefined,
    actor: AppUser,
  ): Promise<void> {
    const now = Timestamp.now();
    const unitToAdd = unitNumber ?? workflow.unit;
    const wasFullySustained = isFullySustained(workflow);
    const updatedUnits = unitToAdd
      ? [...(workflow.sustainedInUnits ?? []), unitToAdd]
      : (workflow.sustainedInUnits ?? []);
    const nowFullySustained = isFullySustained({ ...workflow, sustainedInUnits: updatedUnits });
    const status = nextStatus(workflow.workflowType, {
      fullySustained: nowFullySustained,
      recorded: !!workflow.recordedDate,
      setApart: true,
    });

    this.patch(workflow.id, (w) => ({
      ...w,
      status,
      setApartDate: now,
      setApartBy: actor.displayName,
      ...(unitToAdd ? { sustainedInUnits: [...new Set([...(w.sustainedInUnits ?? []), unitToAdd])] } : {}),
      ...(nowFullySustained && !wasFullySustained ? { sustainedDate: now } : {}),
      ...(status === 'complete' ? { completedDate: now } : {}),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note:
        `Sustained and set apart by ${actor.displayName} in the same visit.` +
        (status === 'complete' ? ' This closes the workflow.' : ''),
    });
  }

  async logSetApart(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'unit' | 'status' | 'sustainedInUnits' | 'recordedDate'>,
    actor: AppUser,
    setApartBy?: string,
  ): Promise<void> {
    if (!hasEnteredFinalizing(workflow.status)) return;
    const now = Timestamp.now();
    const status = nextStatus(workflow.workflowType, {
      fullySustained: isFullySustained(workflow),
      recorded: !!workflow.recordedDate,
      setApart: true,
    });
    const trimmedSetApartBy = setApartBy?.trim();

    this.patch(workflow.id, (w) => ({
      ...w,
      status,
      setApartDate: now,
      ...(trimmedSetApartBy ? { setApartBy: trimmedSetApartBy } : {}),
      ...(status === 'complete' ? { completedDate: now } : {}),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    const noteParts = ['Set apart.'];
    if (trimmedSetApartBy) noteParts.push(`Set apart by ${trimmedSetApartBy}.`);
    if (status === 'complete') noteParts.push('This closes the workflow.');
    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: noteParts.join(' '),
    });
  }

  async assignSetApart(
    workflow: Pick<CallingWorkflow, 'id' | 'status'>,
    actor: AppUser,
    assignee: string,
  ): Promise<void> {
    const now = Timestamp.now();
    const name = assignee.trim();
    this.patch(workflow.id, (w) => ({
      ...w,
      setApartAssignedTo: name || undefined,
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));
    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status: workflow.status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: name ? `Setting apart assigned to ${name}.` : 'Setting apart assignment cleared.',
    });
  }

  async undoSetApart(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'unit' | 'status' | 'sustainedInUnits' | 'recordedDate'>,
    actor: AppUser,
  ): Promise<void> {
    if (!hasEnteredFinalizing(workflow.status)) return;
    const now = Timestamp.now();
    const status = nextStatus(workflow.workflowType, {
      fullySustained: isFullySustained(workflow),
      recorded: !!workflow.recordedDate,
      setApart: false,
    });

    this.patch(workflow.id, (w) => ({
      ...w,
      status,
      setApartDate: undefined,
      setApartBy: undefined,
      ...(status === 'complete' ? {} : { completedDate: undefined }),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: 'Setting apart undone.',
    });
  }

  async recordInLcr(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'unit' | 'status' | 'sustainedInUnits' | 'setApartDate'>,
    actor: AppUser,
  ): Promise<void> {
    if (!hasEnteredFinalizing(workflow.status)) return;
    const now = Timestamp.now();
    const status = nextStatus(workflow.workflowType, {
      fullySustained: isFullySustained(workflow),
      recorded: true,
      setApart: !!workflow.setApartDate,
    });

    this.patch(workflow.id, (w) => ({
      ...w,
      status,
      recordedDate: now,
      ...(status === 'complete' ? { completedDate: now } : {}),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    const noteParts = ['Recorded in LCR.'];
    if (status === 'complete') noteParts.push('This closes the workflow.');
    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: noteParts.join(' '),
    });
  }

  async undoRecordInLcr(
    workflow: Pick<CallingWorkflow, 'id' | 'workflowType' | 'unit' | 'status' | 'sustainedInUnits' | 'setApartDate'>,
    actor: AppUser,
  ): Promise<void> {
    if (!hasEnteredFinalizing(workflow.status)) return;
    const now = Timestamp.now();
    const status = nextStatus(workflow.workflowType, {
      fullySustained: isFullySustained(workflow),
      recorded: false,
      setApart: !!workflow.setApartDate,
    });

    this.patch(workflow.id, (w) => ({
      ...w,
      status,
      recordedDate: undefined,
      ...(status === 'complete' ? {} : { completedDate: undefined }),
      updatedBy: actor.firebaseUid,
      updatedAt: now,
    }));

    this.appendHistory(workflow.id, {
      id: `${workflow.id}-h${Date.now()}`,
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: now,
      note: 'LCR recording undone.',
    });
  }

  async approveByHighCouncil(workflowId: string, actor: AppUser): Promise<void> {
    this.recordHcPosition(workflowId, actor, 'approve', 'hc_approval',
      'High Council approval recorded.');
  }

  async withdrawHighCouncilApproval(workflowId: string, actor: AppUser): Promise<void> {
    this.recordHcPosition(workflowId, actor, 'none', 'hc_withdrawal',
      'High Council approval withdrawn.');
  }

  async raiseHighCouncilConcern(workflowId: string, actor: AppUser): Promise<void> {
    this.recordHcPosition(workflowId, actor, 'concern', 'hc_concern',
      'High Council concern raised.');
  }

  async clearHighCouncilConcern(workflowId: string, actor: AppUser): Promise<void> {
    this.recordHcPosition(workflowId, actor, 'none', 'hc_concern_cleared',
      'High Council concern cleared.');
  }

  /**
   * Mirrors the real service: a member holds at most one position, so
   * every move is "put my uid in exactly one of the two arrays, or
   * neither". The Set de-duplication stands in for arrayUnion.
   */
  private recordHcPosition(
    workflowId: string,
    actor: AppUser,
    position: 'approve' | 'concern' | 'none',
    kind: HistoryEntryKind,
    note: string,
  ): void {
    const now = Timestamp.now();
    const uid = actor.firebaseUid;
    const withUid = (list: string[] | undefined, include: boolean) => {
      const without = (list ?? []).filter((u) => u !== uid);
      return include ? [...without, uid] : without;
    };

    this.patch(workflowId, (w) => ({
      ...w,
      hcApprovalUids: withUid(w.hcApprovalUids, position === 'approve'),
      hcConcernUids: withUid(w.hcConcernUids, position === 'concern'),
      updatedBy: uid,
      updatedAt: now,
    }));

    this.appendHistory(workflowId, {
      id: `${workflowId}-h${Date.now()}`,
      status: 'presidency_approved',
      changedBy: uid,
      changedByName: actor.displayName,
      changedAt: now,
      kind,
      note,
    });
  }

  /**
   * Demo-only: the in-memory half of AnnouncementsService.approveAll /
   * undoBatch (see DemoAnnouncementsService). Same fields and history
   * note the real transaction writes; the conflict checks live in the
   * caller, which validates every item before touching either service.
   */
  applyAnnouncementApproval(
    ids: readonly string[],
    announceOn: string,
    batchId: string,
    note: string,
    actor: AppUser,
  ): void {
    const now = Timestamp.now();
    for (const id of ids) {
      this.patch(id, (w) => ({
        ...w,
        status: 'announcement_approved',
        announcementApprovedDate: now,
        announceOn,
        announcementBatchId: batchId,
        updatedBy: actor.firebaseUid,
        updatedAt: now,
      }));
      this.appendHistory(id, {
        id: `${id}-h${Date.now()}`,
        status: 'announcement_approved',
        changedBy: actor.firebaseUid,
        changedByName: actor.displayName,
        changedAt: now,
        note,
      });
    }
  }

  /** Demo-only: see applyAnnouncementApproval. */
  revertAnnouncementApproval(ids: readonly string[], note: string, actor: AppUser): void {
    const now = Timestamp.now();
    for (const id of ids) {
      let status: CallingWorkflow['status'] = 'accepted';
      this.patch(id, (w) => {
        status = callingStatusBeforeAnnouncement(w);
        const next: CallingWorkflow = { ...w, status, updatedBy: actor.firebaseUid, updatedAt: now };
        delete next.announcementApprovedDate;
        delete next.announceOn;
        delete next.announcementBatchId;
        return next;
      });
      this.appendHistory(id, {
        id: `${id}-h${Date.now()}`,
        status,
        changedBy: actor.firebaseUid,
        changedByName: actor.displayName,
        changedAt: now,
        note,
      });
    }
  }

  /** Demo-only: the current in-memory list, for DemoAnnouncementsService's
   *  conflict checks. */
  snapshot(): readonly CallingWorkflow[] {
    return this.workflows$.value;
  }

  private patch(id: string, fn: (w: CallingWorkflow) => CallingWorkflow): void {
    this.workflows$.next(this.workflows$.value.map((w) => (w.id === id ? fn(w) : w)));
  }

  private appendHistory(id: string, entry: CallingStatusHistoryEntry): void {
    const subject = this.historyFor(id);
    subject.next([...subject.value, entry]);
  }
}
