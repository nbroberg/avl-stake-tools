import { Injectable } from '@angular/core';
import {
  collection,
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  ANNOUNCEMENT_UNDO_NOTE,
  advancementAwaitsAnnouncement,
  announcementApprovalNote,
  callingAwaitsAnnouncement,
  isSunday,
  newAnnouncementBatchId,
  callingStatusBeforeAnnouncement,
  ADVANCEMENT_STATUS_BEFORE_ANNOUNCEMENT,
} from './announcement';
import { advancementVisibleToHighCouncil, callingVisibleToHighCouncil } from './hc-visibility';
import type { AppUser, CallingWorkflow, PriesthoodAdvancementWorkflow } from '../models/types';

const CALLINGS = 'callingWorkflows';
const ADVANCEMENTS = 'priesthoodAdvancements';

/** Each item costs two writes (the workflow and its history entry), and a
 *  Firestore transaction is capped at 500. */
const MAX_ITEMS = 240;

export interface AnnouncementItems {
  callings: Pick<CallingWorkflow, 'id' | 'workflowType' | 'callingName'>[];
  advancements: Pick<PriesthoodAdvancementWorkflow, 'id'>[];
}

/** Thrown when something in the list changed between loading the page and
 *  clicking - nothing was written; the page should refresh and try again. */
export class AnnouncementConflictError extends Error {
  constructor() {
    super('Something on this list changed since the page loaded. Nothing was saved - review the list and try again.');
    this.name = 'AnnouncementConflictError';
  }
}

/**
 * The stake presidency's "Approve all for announcement" and its undo - see
 * core/announcement.ts for the stage itself.
 *
 * Both run as ONE Firestore transaction across callingWorkflows and
 * priesthoodAdvancements, so the whole list is approved (or put back) or
 * none of it is. Each document is re-read inside the transaction and the
 * write is refused if its status moved in the meantime (say, someone
 * rolled one back from another device) - all-or-nothing should mean the
 * list the presidency actually looked at.
 */
@Injectable({ providedIn: 'root' })
export class AnnouncementsService {
  /** Returns the batch id shared by every item approved. */
  async approveAll(items: AnnouncementItems, announceOn: string, actor: AppUser): Promise<string> {
    if (!isSunday(announceOn)) throw new Error('Pick a Sunday to announce on.');
    const total = items.callings.length + items.advancements.length;
    if (total === 0) throw new Error('Nothing is waiting for announcement approval.');
    if (total > MAX_ITEMS) {
      throw new Error(`That's more than ${MAX_ITEMS} items at once - more than one save can hold.`);
    }

    const batchId = newAnnouncementBatchId();
    const note = announcementApprovalNote(announceOn, total);
    const approval = {
      status: 'announcement_approved',
      announcementApprovedDate: serverTimestamp(),
      announceOn,
      announcementBatchId: batchId,
      updatedBy: actor.firebaseUid,
      updatedAt: serverTimestamp(),
    };

    await runTransaction(db, async (tx) => {
      const callingRefs = items.callings.map((c) => doc(db, CALLINGS, c.id));
      const advancementRefs = items.advancements.map((a) => doc(db, ADVANCEMENTS, a.id));
      // All reads before any write - a Firestore transaction requirement.
      const callingSnaps = await Promise.all(callingRefs.map((r) => tx.get(r)));
      const advancementSnaps = await Promise.all(advancementRefs.map((r) => tx.get(r)));
      if (
        callingSnaps.some((s) => !s.exists() || !callingAwaitsAnnouncement(s.data() as CallingWorkflow)) ||
        advancementSnaps.some(
          (s) => !s.exists() || !advancementAwaitsAnnouncement(s.data() as PriesthoodAdvancementWorkflow),
        )
      ) {
        throw new AnnouncementConflictError();
      }

      items.callings.forEach((c, i) => {
        tx.update(callingRefs[i], {
          ...approval,
          hcVisible: callingVisibleToHighCouncil(c, 'announcement_approved'),
        });
        this.addHistory(tx, callingRefs[i], 'announcement_approved', note, actor);
      });
      items.advancements.forEach((_, i) => {
        tx.update(advancementRefs[i], {
          ...approval,
          hcVisible: advancementVisibleToHighCouncil('announcement_approved'),
        });
        this.addHistory(tx, advancementRefs[i], 'announcement_approved', note, actor);
      });
    });

    return batchId;
  }

  /**
   * Put every item of one batch back to waiting. Refused (nothing written)
   * unless each is still at `announcement_approved` with that batch id -
   * once anything in it has been presented, items are stepped back one at
   * a time from their own pages instead.
   */
  async undoBatch(items: AnnouncementItems, batchId: string, actor: AppUser): Promise<void> {
    const total = items.callings.length + items.advancements.length;
    if (total === 0) return;
    if (total > MAX_ITEMS) throw new Error(`That's more than ${MAX_ITEMS} items at once.`);

    const cleared = {
      announcementApprovedDate: deleteField(),
      announceOn: deleteField(),
      announcementBatchId: deleteField(),
      updatedBy: actor.firebaseUid,
      updatedAt: serverTimestamp(),
    };
    const stillInBatch = (data: unknown) => {
      const d = data as { status?: string; announcementBatchId?: string } | undefined;
      return d?.status === 'announcement_approved' && d.announcementBatchId === batchId;
    };

    await runTransaction(db, async (tx) => {
      const callingRefs = items.callings.map((c) => doc(db, CALLINGS, c.id));
      const advancementRefs = items.advancements.map((a) => doc(db, ADVANCEMENTS, a.id));
      const snaps = await Promise.all([...callingRefs, ...advancementRefs].map((r) => tx.get(r)));
      if (snaps.some((s) => !s.exists() || !stillInBatch(s.data()))) {
        throw new AnnouncementConflictError();
      }

      items.callings.forEach((c, i) => {
        const status = callingStatusBeforeAnnouncement(c);
        tx.update(callingRefs[i], { ...cleared, status, hcVisible: callingVisibleToHighCouncil(c, status) });
        this.addHistory(tx, callingRefs[i], status, ANNOUNCEMENT_UNDO_NOTE, actor);
      });
      items.advancements.forEach((_, i) => {
        const status = ADVANCEMENT_STATUS_BEFORE_ANNOUNCEMENT;
        tx.update(advancementRefs[i], { ...cleared, status, hcVisible: advancementVisibleToHighCouncil(status) });
        this.addHistory(tx, advancementRefs[i], status, ANNOUNCEMENT_UNDO_NOTE, actor);
      });
    });
  }

  private addHistory(
    tx: { set: (ref: DocumentReference, data: Record<string, unknown>) => unknown },
    parent: DocumentReference,
    status: string,
    note: string,
    actor: AppUser,
  ): void {
    tx.set(doc(collection(parent, 'history')), {
      status,
      changedBy: actor.firebaseUid,
      changedByName: actor.displayName,
      changedAt: serverTimestamp(),
      note,
    });
  }
}
