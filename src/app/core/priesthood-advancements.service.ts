import { Injectable, inject } from '@angular/core';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type WithFieldValue,
} from 'firebase/firestore';
import { Observable } from 'rxjs';
import { db } from './firebase';
import { DATE_FIELD_BY_ADVANCEMENT_STATUS, getPreviousStatus } from './advancement-status';
import { AuthService } from './auth.service';
import { advancementVisibleToHighCouncil } from './hc-visibility';
import { HC_QUORUM_REQUIRED } from './quorum';
import { isHighCouncil } from './roles';
import { RosterSyncService } from './roster-sync.service';
import type {
  AdvancementHistoryEntry,
  AdvancementStatus,
  AppUser,
  HistoryEntryKind,
  PriesthoodAdvancementType,
  PriesthoodAdvancementWorkflow,
} from '../models/types';

const COLLECTION = 'priesthoodAdvancements';

export interface NewAdvancementWorkflowInput {
  advancementType: PriesthoodAdvancementType;
  personId: string;
  personName: string;
  /** Ward or branch unit number; omitted for a stake-level record. */
  unit?: string;
  notes?: string;
}

export interface AdvanceAdvancementStatusOptions {
  /** Display name of who performed the ordination. Required when
   *  advancing to `ordained`; ignored otherwise. */
  ordainedBy?: string;
  /** Optional per-transition note appended to the audit history. */
  note?: string;
}

/**
 * Firestore-backed service for priesthood advancements (Priest -> Elder,
 * Elder -> High Priest). Mirrors CallingsService's shape and semantics -
 * same high council vote mechanics via recordHcPosition - but against its
 * own collection and a shorter, bishop-free status ladder (see
 * core/advancement-status.ts).
 */
@Injectable({ providedIn: 'root' })
export class PriesthoodAdvancementsService {
  private readonly rosterSync = inject(RosterSyncService);
  private readonly auth = inject(AuthService);

  /**
   * @param filters.limit Caps how many docs the query pulls, newest first.
   *   Omit to fetch every workflow (needed by lookups that must find any
   *   given workflow, e.g. the dashboard counts and detail pages).
   */
  listWorkflows(filters?: {
    unit?: string;
    limit?: number;
  }): Observable<PriesthoodAdvancementWorkflow[]> {
    return new Observable<PriesthoodAdvancementWorkflow[]>((subscriber) => {
      // See CallingsService.listWorkflows for why a high councilor's query
      // must ask for hcVisible itself.
      const q = query(
        collection(db, COLLECTION),
        ...(isHighCouncil(this.auth.appUser()) ? [where('hcVisible', '==', true)] : []),
        ...(filters?.unit ? [where('unit', '==', filters.unit)] : []),
        orderBy('createdAt', 'desc'),
        ...(filters?.limit ? [limit(filters.limit)] : []),
      );

      return onSnapshot(
        q,
        (snap) =>
          subscriber.next(
            snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PriesthoodAdvancementWorkflow),
          ),
        (err) => subscriber.error(err),
      );
    });
  }

  history(workflowId: string): Observable<AdvancementHistoryEntry[]> {
    return new Observable<AdvancementHistoryEntry[]>((subscriber) => {
      const q = query(
        collection(db, COLLECTION, workflowId, 'history'),
        orderBy('changedAt', 'asc'),
      );
      return onSnapshot(
        q,
        (snap) =>
          subscriber.next(
            snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AdvancementHistoryEntry),
          ),
        (err) => subscriber.error(err),
      );
    });
  }

  async create(input: NewAdvancementWorkflowInput, actor: AppUser): Promise<string> {
    const initialStatus: AdvancementStatus = 'proposed';
    const docRef = await addDoc(collection(db, COLLECTION), {
      ...input,
      status: initialStatus,
      hcVisible: advancementVisibleToHighCouncil(initialStatus),
      proposedDate: serverTimestamp(),
      hcApprovalUids: [],
      hcConcernUids: [],
      hcRequired: HC_QUORUM_REQUIRED,
      createdBy: actor.firebaseUid,
      updatedBy: actor.firebaseUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await addDoc(collection(db, COLLECTION, docRef.id, 'history'), {
      status: initialStatus,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: serverTimestamp(),
      note: 'Workflow created.',
    } satisfies WithFieldValue<Omit<AdvancementHistoryEntry, 'id'>>);

    return docRef.id;
  }

  async advanceStatus(
    workflow: Pick<PriesthoodAdvancementWorkflow, 'id'>,
    newStatus: string,
    actor: AppUser,
    options: AdvanceAdvancementStatusOptions = {},
  ): Promise<void> {
    const ref = doc(db, COLLECTION, workflow.id);
    const dateField = DATE_FIELD_BY_ADVANCEMENT_STATUS[newStatus];
    const ordainedBy = newStatus === 'ordained' ? options.ordainedBy?.trim() : undefined;
    // Recording in LCR is the last real-world step - nothing follows it -
    // so it finalizes the workflow straight to `complete` rather than
    // waiting on a separate "mark complete" click. See CallingsService.
    const finalizes = newStatus === 'recorded_in_lcr';
    const status = finalizes ? 'complete' : newStatus;

    await runTransaction(db, async (tx) => {
      tx.update(ref, {
        status,
        hcVisible: advancementVisibleToHighCouncil(status),
        updatedBy: actor.firebaseUid,
        updatedAt: serverTimestamp(),
        ...(dateField ? { [dateField]: serverTimestamp() } : {}),
        ...(finalizes ? { completedDate: serverTimestamp() } : {}),
        ...(ordainedBy ? { ordainedBy } : {}),
      });
    });

    const noteParts: string[] = [];
    if (ordainedBy) noteParts.push(`Ordained by ${ordainedBy}.`);
    if (finalizes) noteParts.push('Recorded in LCR; this finalizes the workflow.');
    if (options.note?.trim()) noteParts.push(options.note.trim());
    const note = noteParts.join(' ');

    await addDoc(collection(db, COLLECTION, workflow.id, 'history'), {
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: serverTimestamp(),
      ...(note ? { note } : {}),
    } satisfies WithFieldValue<Omit<AdvancementHistoryEntry, 'id'>>);

    if (finalizes) await this.rosterSync.flagRequired(actor);
  }

  /** See CallingsService.rollbackStatus - identical semantics, minus the
   *  interview_assigned/set_apart fields this ladder doesn't have; it clears
   *  ordainedBy instead when undoing arrival at `ordained`. */
  async rollbackStatus(
    workflow: Pick<PriesthoodAdvancementWorkflow, 'id' | 'status'>,
    actor: AppUser,
    note?: string,
  ): Promise<void> {
    const previousStatus = getPreviousStatus(workflow.status);
    if (!previousStatus) return;

    const dateField = DATE_FIELD_BY_ADVANCEMENT_STATUS[workflow.status];

    await updateDoc(doc(db, COLLECTION, workflow.id), {
      status: previousStatus,
      hcVisible: advancementVisibleToHighCouncil(previousStatus),
      updatedBy: actor.firebaseUid,
      updatedAt: serverTimestamp(),
      ...(dateField ? { [dateField]: deleteField() } : {}),
      ...(workflow.status === 'ordained' ? { ordainedBy: deleteField() } : {}),
      ...(workflow.status === 'complete' ? { recordedDate: deleteField() } : {}),
      ...(workflow.status === 'announcement_approved'
        ? { announceOn: deleteField(), announcementBatchId: deleteField() }
        : {}),
    });

    await addDoc(collection(db, COLLECTION, workflow.id, 'history'), {
      status: previousStatus,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: serverTimestamp(),
      note: note?.trim()
        ? `Rolled back by the stake presidency. ${note.trim()}`
        : 'Rolled back by the stake presidency.',
    } satisfies WithFieldValue<Omit<AdvancementHistoryEntry, 'id'>>);
  }

  async updateNotes(workflowId: string, notes: string, actor: AppUser): Promise<void> {
    await updateDoc(doc(db, COLLECTION, workflowId), {
      notes,
      updatedBy: actor.firebaseUid,
      updatedAt: serverTimestamp(),
    });
  }

  /** See CallingsService.deleteWorkflow - identical semantics. */
  async deleteWorkflow(workflowId: string): Promise<void> {
    await deleteDoc(doc(db, COLLECTION, workflowId));
  }

  /** See CallingsService.approveByHighCouncil - identical semantics. */
  async approveByHighCouncil(workflowId: string, actor: AppUser): Promise<void> {
    await this.recordHcPosition(workflowId, actor, {
      approve: true,
      kind: 'hc_approval',
      note: 'High Council approval recorded.',
    });
  }

  /** See CallingsService.withdrawHighCouncilApproval. */
  async withdrawHighCouncilApproval(workflowId: string, actor: AppUser): Promise<void> {
    await this.recordHcPosition(workflowId, actor, {
      approve: false,
      kind: 'hc_withdrawal',
      note: 'High Council approval withdrawn.',
    });
  }

  /** See CallingsService.raiseHighCouncilConcern. */
  async raiseHighCouncilConcern(workflowId: string, actor: AppUser): Promise<void> {
    await this.recordHcPosition(workflowId, actor, {
      concern: true,
      kind: 'hc_concern',
      note: 'High Council concern raised.',
    });
  }

  /** See CallingsService.clearHighCouncilConcern. */
  async clearHighCouncilConcern(workflowId: string, actor: AppUser): Promise<void> {
    await this.recordHcPosition(workflowId, actor, {
      concern: false,
      kind: 'hc_concern_cleared',
      note: 'High Council concern cleared.',
    });
  }

  /**
   * The one write shape behind all four high council actions - identical
   * pattern to CallingsService.recordHcPosition. See there for the
   * mutual-exclusion rationale.
   */
  private async recordHcPosition(
    workflowId: string,
    actor: AppUser,
    move: {
      approve?: boolean;
      concern?: boolean;
      kind: HistoryEntryKind;
      note: string;
    },
  ): Promise<void> {
    const uid = actor.firebaseUid;
    const patch: Record<string, unknown> = {
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };

    if (move.approve === true) {
      patch['hcApprovalUids'] = arrayUnion(uid);
      patch['hcConcernUids'] = arrayRemove(uid);
    } else if (move.approve === false) {
      patch['hcApprovalUids'] = arrayRemove(uid);
    }

    if (move.concern === true) {
      patch['hcConcernUids'] = arrayUnion(uid);
      patch['hcApprovalUids'] = arrayRemove(uid);
    } else if (move.concern === false) {
      patch['hcConcernUids'] = arrayRemove(uid);
    }

    await updateDoc(doc(db, COLLECTION, workflowId), patch);
    await addDoc(collection(db, COLLECTION, workflowId, 'history'), {
      status: 'presidency_approved',
      changedBy: uid,
      changedByName: actor.displayName,
      changedAt: serverTimestamp(),
      kind: move.kind,
      note: move.note,
    } satisfies WithFieldValue<Omit<AdvancementHistoryEntry, 'id'>>);
  }
}
