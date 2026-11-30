import { Injectable, inject } from '@angular/core';
import {
  ANNOUNCEMENT_UNDO_NOTE,
  advancementAwaitsAnnouncement,
  announcementApprovalNote,
  callingAwaitsAnnouncement,
  isSunday,
  newAnnouncementBatchId,
} from '../announcement';
import {
  AnnouncementConflictError,
  type AnnouncementItems,
  type AnnouncementsService,
} from '../announcements.service';
import { CallingsService } from '../callings.service';
import { PriesthoodAdvancementsService } from '../priesthood-advancements.service';
import type { AppUser } from '../../models/types';
import type { DemoCallingsService } from './demo-callings.service';
import type { DemoPriesthoodAdvancementsService } from './demo-priesthood-advancements.service';

/**
 * In-memory stand-in for AnnouncementsService. Validates every item first
 * - the same all-or-nothing conflict check the real transaction makes -
 * and only then writes through the two demo workflow services.
 */
@Injectable()
export class DemoAnnouncementsService implements Pick<AnnouncementsService, 'approveAll' | 'undoBatch'> {
  // In demo mode these tokens resolve to the demo classes - see demo-providers.ts.
  private readonly callings = inject(CallingsService) as unknown as DemoCallingsService;
  private readonly advancements = inject(PriesthoodAdvancementsService) as unknown as DemoPriesthoodAdvancementsService;

  async approveAll(items: AnnouncementItems, announceOn: string, actor: AppUser): Promise<string> {
    if (!isSunday(announceOn)) throw new Error('Pick a Sunday to announce on.');
    const total = items.callings.length + items.advancements.length;
    if (total === 0) throw new Error('Nothing is waiting for announcement approval.');

    const callingsNow = new Map(this.callings.snapshot().map((w) => [w.id, w]));
    const advancementsNow = new Map(this.advancements.snapshot().map((w) => [w.id, w]));
    const stale =
      items.callings.some((c) => {
        const w = callingsNow.get(c.id);
        return !w || !callingAwaitsAnnouncement(w);
      }) ||
      items.advancements.some((a) => {
        const w = advancementsNow.get(a.id);
        return !w || !advancementAwaitsAnnouncement(w);
      });
    if (stale) throw new AnnouncementConflictError();

    const batchId = newAnnouncementBatchId();
    const note = announcementApprovalNote(announceOn, total);
    this.callings.applyAnnouncementApproval(items.callings.map((c) => c.id), announceOn, batchId, note, actor);
    this.advancements.applyAnnouncementApproval(items.advancements.map((a) => a.id), announceOn, batchId, note, actor);
    return batchId;
  }

  async undoBatch(items: AnnouncementItems, batchId: string, actor: AppUser): Promise<void> {
    const inBatch = (w: { status: string; announcementBatchId?: string } | undefined) =>
      !!w && w.status === 'announcement_approved' && w.announcementBatchId === batchId;
    const callingsNow = new Map(this.callings.snapshot().map((w) => [w.id, w]));
    const advancementsNow = new Map(this.advancements.snapshot().map((w) => [w.id, w]));
    if (
      items.callings.some((c) => !inBatch(callingsNow.get(c.id))) ||
      items.advancements.some((a) => !inBatch(advancementsNow.get(a.id)))
    ) {
      throw new AnnouncementConflictError();
    }
    this.callings.revertAnnouncementApproval(items.callings.map((c) => c.id), ANNOUNCEMENT_UNDO_NOTE, actor);
    this.advancements.revertAnnouncementApproval(items.advancements.map((a) => a.id), ANNOUNCEMENT_UNDO_NOTE, actor);
  }
}
