import { describe, expect, it } from 'vitest';
import {
  addDays,
  announcementApprovalNote,
  defaultAnnounceOn,
  formatAnnounceOn,
  hcSundayPhase,
  isSunday,
  latestUndoableBatch,
  stakeClock,
  sundayChoices,
} from '../src/app/core/announcement';
import { getNextStatuses as getNextAdvancementStatuses } from '../src/app/core/advancement-status';
import { canAdvanceStatus, canApproveAnnouncements } from '../src/app/core/roles';
import { advancementNeedsSustaining, needsOrdination } from '../src/app/core/sunday-visit';
import type { AppUser, PriesthoodAdvancementWorkflow } from '../src/app/models/types';

// 2026-11-29 is a Sunday. Eastern Time is UTC-5 in winter, UTC-4 in summer.
const at = (iso: string) => new Date(iso);

describe('stakeClock (Eastern Time, whatever the device says)', () => {
  it('reads the stake-local date, weekday and hour', () => {
    expect(stakeClock(at('2026-11-29T14:59:00Z'))).toEqual({ date: '2026-11-29', weekday: 0, hour: 9 });
  });

  it('is still Saturday in the stake late Saturday evening, even though it is Sunday in UTC', () => {
    expect(stakeClock(at('2026-11-29T03:00:00Z'))).toEqual({ date: '2026-11-28', weekday: 6, hour: 22 });
  });
});

describe('defaultAnnounceOn', () => {
  it('is today on a Sunday before noon', () => {
    expect(defaultAnnounceOn(at('2026-11-29T16:59:00Z'))).toBe('2026-11-29'); // 11:59 AM EST
  });

  it('is next Sunday from noon on a Sunday', () => {
    expect(defaultAnnounceOn(at('2026-11-29T17:00:00Z'))).toBe('2026-12-06'); // 12:00 PM EST
  });

  it('respects daylight saving time', () => {
    // 2026-06-07 is a Sunday; EDT is UTC-4.
    expect(defaultAnnounceOn(at('2026-06-07T15:59:00Z'))).toBe('2026-06-07'); // 11:59 AM EDT
    expect(defaultAnnounceOn(at('2026-06-07T16:00:00Z'))).toBe('2026-06-14'); // 12:00 PM EDT
  });

  it('is the coming Sunday any other day of the week', () => {
    expect(defaultAnnounceOn(at('2026-11-30T17:00:00Z'))).toBe('2026-12-06'); // Monday
    expect(defaultAnnounceOn(at('2026-12-05T23:00:00Z'))).toBe('2026-12-06'); // Saturday evening
    expect(defaultAnnounceOn(at('2026-11-29T03:00:00Z'))).toBe('2026-11-29'); // Saturday 10 PM EST
  });

  it('offers the default followed by the next Sundays', () => {
    expect(sundayChoices(at('2026-11-30T17:00:00Z'), 3)).toEqual(['2026-12-06', '2026-12-13', '2026-12-20']);
  });
});

describe('date helpers', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-27', 6)).toBe('2027-01-02');
    expect(addDays('2026-12-06', -6)).toBe('2026-11-30');
  });

  it('recognizes Sundays', () => {
    expect(isSunday('2026-12-06')).toBe(true);
    expect(isSunday('2026-12-05')).toBe(false);
    expect(isSunday('not-a-date')).toBe(false);
  });

  it('formats the target Sunday', () => {
    expect(formatAnnounceOn('2026-12-06', at('2026-11-30T17:00:00Z'))).toBe('Sun, Dec 6');
    expect(formatAnnounceOn('2027-01-03', at('2026-11-30T17:00:00Z'))).toBe('Sun, Jan 3, 2027');
  });

  it('writes one audit note for the whole batch', () => {
    const now = at('2026-11-30T17:00:00Z');
    expect(announcementApprovalNote('2026-12-06', 1, now)).toBe('Approved for announcement on or after Sun, Dec 6.');
    expect(announcementApprovalNote('2026-12-06', 3, now)).toBe(
      'Approved for announcement on or after Sun, Dec 6, together with 2 other items.',
    );
  });
});

describe('hcSundayPhase (what a high councilor sees)', () => {
  const approved = { status: 'announcement_approved', announceOn: '2026-12-06' };

  it('hides an item more than a week before its Sunday', () => {
    expect(hcSundayPhase(approved, '2026-11-29')).toBe('hidden');
  });

  it('previews it read-only from the Monday before', () => {
    expect(hcSundayPhase(approved, '2026-11-30')).toBe('preview');
    expect(hcSundayPhase(approved, '2026-12-05')).toBe('preview');
  });

  it('makes it actionable on the Sunday, and keeps it there if it is delayed', () => {
    expect(hcSundayPhase(approved, '2026-12-06')).toBe('ready');
    expect(hcSundayPhase(approved, '2026-12-20')).toBe('ready');
  });

  it('treats an item with no date, or already partway through sustaining, as ready', () => {
    expect(hcSundayPhase({ status: 'announcement_approved' }, '2026-11-01')).toBe('ready');
    expect(hcSundayPhase({ status: 'sustained', announceOn: '2026-12-20' }, '2026-11-01')).toBe('ready');
  });
});

describe('latestUndoableBatch', () => {
  const ts = (ms: number) => ({ toMillis: () => ms });
  const item = (status: string, batch: string, approvedAt: number) => ({
    status,
    announcementBatchId: batch,
    announceOn: '2026-12-06',
    announcementApprovedDate: ts(approvedAt),
  });

  it('offers the most recent batch while everything in it is still waiting to be presented', () => {
    const batch = latestUndoableBatch(
      [item('announcement_approved', 'old', 1), item('announcement_approved', 'new', 2)],
      [item('announcement_approved', 'new', 2)],
    );
    expect(batch?.batchId).toBe('new');
    expect(batch?.callings).toHaveLength(1);
    expect(batch?.advancements).toHaveLength(1);
  });

  it('offers nothing once any item in the latest batch has been presented', () => {
    expect(
      latestUndoableBatch([item('announcement_approved', 'new', 2), item('sustained', 'new', 2)], []),
    ).toBeNull();
  });

  it('never falls back to an older batch', () => {
    expect(
      latestUndoableBatch([item('announcement_approved', 'old', 1), item('sustained', 'new', 2)], []),
    ).toBeNull();
  });

  it('offers nothing when nothing has been approved', () => {
    expect(latestUndoableBatch([{ status: 'accepted' }], [])).toBeNull();
  });
});

describe('roles around announcement approval', () => {
  const user = (role: AppUser['role']): AppUser => ({
    firebaseUid: role,
    email: '',
    displayName: role,
    role,
    active: true,
  });

  it('never allows approval one item at a time, not even for the presidency', () => {
    expect(canAdvanceStatus(user('stake_presidency'), 'accepted', 'announcement_approved')).toBe(false);
    expect(canAdvanceStatus(user('high_council'), 'released', 'announcement_approved')).toBe(false);
  });

  it('lets only the presidency approve all', () => {
    expect(canApproveAnnouncements(user('stake_presidency'))).toBe(true);
    expect(canApproveAnnouncements(user('high_council'))).toBe(false);
  });

  it('lets a high councilor present only once approved for announcement', () => {
    const hc = user('high_council');
    expect(canAdvanceStatus(hc, 'accepted', 'sustained')).toBe(false);
    expect(canAdvanceStatus(hc, 'announcement_approved', 'sustained')).toBe(true);
    expect(canAdvanceStatus(hc, 'announcement_approved', 'set_apart')).toBe(true);
    expect(canAdvanceStatus(hc, 'high_council_approved', 'ordained')).toBe(false);
    expect(canAdvanceStatus(hc, 'announcement_approved', 'ordained')).toBe(false);
    expect(canAdvanceStatus(hc, 'sustained', 'ordained')).toBe(true);
  });
});

describe('priesthood advancements and announcement', () => {
  it('is approved for announcement, then sustained, before ordination', () => {
    expect(getNextAdvancementStatuses('high_council_approved')).toEqual(['announcement_approved']);
    expect(getNextAdvancementStatuses('announcement_approved')).toEqual(['sustained']);
    expect(getNextAdvancementStatuses('sustained')).toEqual(['ordained']);
  });

  it('lists an advancement for sustaining once approved, and for ordination once sustained', () => {
    const adv = (status: PriesthoodAdvancementWorkflow['status']) =>
      ({ status }) as PriesthoodAdvancementWorkflow;
    expect(advancementNeedsSustaining(adv('high_council_approved'))).toBe(false);
    expect(advancementNeedsSustaining(adv('announcement_approved'))).toBe(true);
    expect(advancementNeedsSustaining(adv('sustained'))).toBe(false);
    expect(needsOrdination(adv('announcement_approved'))).toBe(false);
    expect(needsOrdination(adv('sustained'))).toBe(true);
  });
});
