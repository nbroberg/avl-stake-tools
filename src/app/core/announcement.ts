import type { CallingWorkflow, PriesthoodAdvancementWorkflow } from '../models/types';

/**
 * The "Approved for Announcement" stage, shared by callings, releases and
 * priesthood advancements.
 *
 * Once a calling is accepted (or a release extended, or an advancement
 * approved by the high council), it waits for the stake presidency to
 * clear it for announcement. The presidency does that for everything
 * waiting at once - there is deliberately no per-item approval - and picks
 * the Sunday it may first be presented (`announceOn`).
 *
 * That date only shapes what a HIGH COUNCILOR sees on their Sunday list:
 * the item appears from the Monday before (so they can prepare), read-only,
 * and becomes actionable on the Sunday itself. Anything not presented that
 * Sunday simply stays on the list - delays are normal. The stake
 * presidency is never held to the date: they can record a sustaining any
 * time, so the record matches what actually happened.
 *
 * Dates here are plain stake-local calendar dates (YYYY-MM-DD strings),
 * compared as strings, all reckoned in the stake's own time zone rather
 * than the viewer's device - so "today" and "the coming Sunday" mean the
 * same thing for everyone.
 */

/** The stake meets in Eastern Time. */
export const STAKE_TIME_ZONE = 'America/New_York';

/**
 * Before this hour on a Sunday, "the coming Sunday" is still today, so an
 * approval made that morning can still be presented the same day. From
 * noon on, the default moves to next Sunday.
 */
export const SUNDAY_CUTOFF_HOUR = 12;

/** How many days before the target Sunday a high councilor starts seeing an
 *  item: 6 = from the Monday before. */
export const HC_NOTICE_DAYS = 6;

export interface StakeClock {
  /** Today's stake-local date, YYYY-MM-DD. */
  date: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** 0-23, stake-local. */
  hour: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function stakeClock(now: Date = new Date()): StakeClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: STAKE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    weekday: WEEKDAYS.indexOf(get('weekday')),
    hour: Number(get('hour')) % 24,
  };
}

/** Today's stake-local date. */
export function stakeToday(now: Date = new Date()): string {
  return stakeClock(now).date;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Calendar arithmetic on a YYYY-MM-DD date - no time zone involved. */
export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isSunday(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && parseIsoDate(iso).getUTCDay() === 0;
}

/**
 * The Sunday "Approve all" offers by default: today if it's Sunday before
 * SUNDAY_CUTOFF_HOUR, otherwise the next Sunday.
 */
export function defaultAnnounceOn(now: Date = new Date()): string {
  const clock = stakeClock(now);
  if (clock.weekday === 0 && clock.hour < SUNDAY_CUTOFF_HOUR) return clock.date;
  return addDays(clock.date, 7 - clock.weekday);
}

/** The default Sunday followed by the next few, for the date picker. */
export function sundayChoices(now: Date = new Date(), count = 8): string[] {
  const first = defaultAnnounceOn(now);
  return Array.from({ length: count }, (_, i) => addDays(first, i * 7));
}

/** "Sun, Dec 6" - or with the year when it isn't the current one. */
export function formatAnnounceOn(iso: string, now: Date = new Date()): string {
  const date = parseIsoDate(iso);
  const sameYear = iso.slice(0, 4) === stakeToday(now).slice(0, 4);
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** A calling or release waiting on announcement approval. */
export function callingAwaitsAnnouncement(w: Pick<CallingWorkflow, 'status'>): boolean {
  return w.status === 'accepted' || w.status === 'released';
}

/** A priesthood advancement waiting on announcement approval. */
export function advancementAwaitsAnnouncement(w: Pick<PriesthoodAdvancementWorkflow, 'status'>): boolean {
  return w.status === 'high_council_approved';
}

/**
 * Where an item that's ready to present (or partway through being
 * presented) sits on a high councilor's Sunday list:
 *  - 'hidden'  - more than HC_NOTICE_DAYS before its Sunday;
 *  - 'preview' - the week before: shown, read-only, so they can prepare;
 *  - 'ready'   - its Sunday has come (or it has no date - approved before
 *                dates existed, or already partway through sustaining).
 * Only the `announcement_approved` status carries a pending date; anything
 * later has already been presented somewhere.
 */
export type HcSundayPhase = 'hidden' | 'preview' | 'ready';

export function hcSundayPhase(
  item: { status: string; announceOn?: string },
  today: string,
): HcSundayPhase {
  if (item.status !== 'announcement_approved' || !item.announceOn) return 'ready';
  if (today >= item.announceOn) return 'ready';
  if (today >= addDays(item.announceOn, -HC_NOTICE_DAYS)) return 'preview';
  return 'hidden';
}

/** A fresh id shared by every item approved in one "Approve all". */
export function newAnnouncementBatchId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The status a calling or release returns to if its announcement approval
 *  is undone. */
export function callingStatusBeforeAnnouncement(
  w: Pick<CallingWorkflow, 'workflowType'>,
): 'accepted' | 'released' {
  return w.workflowType === 'release' ? 'released' : 'accepted';
}

/** The status a priesthood advancement returns to if its announcement
 *  approval is undone. */
export const ADVANCEMENT_STATUS_BEFORE_ANNOUNCEMENT = 'high_council_approved' as const;

/** The audit-trail note written on every item in an "Approve all". */
export function announcementApprovalNote(announceOn: string, total: number, now: Date = new Date()): string {
  const others = total - 1;
  return (
    `Approved for announcement on or after ${formatAnnounceOn(announceOn, now)}` +
    (others > 0 ? `, together with ${others} other item${others === 1 ? '' : 's'}.` : '.')
  );
}

export const ANNOUNCEMENT_UNDO_NOTE = 'Announcement approval undone by the stake presidency.';

/**
 * The most recent "Approve all" that can still be undone as a whole: every
 * item that carries its batch id is still sitting at
 * `announcement_approved` (nothing in it has been sustained, ordained or
 * stepped back yet). Returns null when there's no such batch. Only the
 * latest batch is ever offered - this is a "take that back" for the click
 * just made, not a general history browser.
 */
export interface AnnouncementBatch<C, A> {
  batchId: string;
  announceOn?: string;
  callings: C[];
  advancements: A[];
}

type Batchable = {
  status: string;
  announcementBatchId?: string;
  announceOn?: string;
  announcementApprovedDate?: { toMillis(): number };
};

export function latestUndoableBatch<C extends Batchable, A extends Batchable>(
  callings: readonly C[],
  advancements: readonly A[],
): AnnouncementBatch<C, A> | null {
  let latestId: string | null = null;
  let latestAt = -Infinity;
  for (const item of [...callings, ...advancements]) {
    if (!item.announcementBatchId || !item.announcementApprovedDate) continue;
    const at = item.announcementApprovedDate.toMillis();
    if (at > latestAt) {
      latestAt = at;
      latestId = item.announcementBatchId;
    }
  }
  if (!latestId) return null;
  const inBatch = <T extends Batchable>(list: readonly T[]) =>
    list.filter((w) => w.announcementBatchId === latestId);
  const batch = { batchId: latestId, callings: inBatch(callings), advancements: inBatch(advancements) };
  const all: Batchable[] = [...batch.callings, ...batch.advancements];
  if (all.some((w) => w.status !== 'announcement_approved')) return null;
  return { ...batch, announceOn: all[0]?.announceOn };
}
