import { describe, expect, it } from 'vitest';
import { getNextStatuses, getPreviousStatus, hasEnteredFinalizing } from '../src/app/core/calling-status';

describe('getNextStatuses (calling lifecycle)', () => {
  it('walks the full calling lifecycle in order', () => {
    const path: string[] = ['proposed'];
    while (true) {
      const next = getNextStatuses('calling', path[path.length - 1]);
      if (next.length === 0) break;
      path.push(next[0]);
    }
    expect(path).toEqual([
      'proposed',
      'presidency_approved',
      'high_council_approved',
      'interview_assigned',
      'calling_extended',
      'accepted',
      'announcement_approved',
      'sustained',
      'set_apart',
      'recorded_in_lcr',
      'complete',
    ]);
  });

  it('returns no further statuses once complete', () => {
    expect(getNextStatuses('calling', 'complete')).toEqual([]);
  });

  it('returns empty for an unknown status', () => {
    expect(getNextStatuses('calling', 'bogus')).toEqual([]);
  });

  it('skips high_council_approved for callings that do not need SP+HC approval', () => {
    // Elders Quorum Secretary is approved by the bishopric, not the SP+HC,
    // so the workflow should walk from presidency_approved straight to
    // interview_assigned.
    const path: string[] = ['proposed'];
    while (true) {
      const next = getNextStatuses('calling', path[path.length - 1], 'Elders Quorum Secretary');
      if (next.length === 0) break;
      path.push(next[0]);
    }
    expect(path).toEqual([
      'proposed',
      'presidency_approved',
      'interview_assigned',
      'calling_extended',
      'accepted',
      'announcement_approved',
      'sustained',
      'set_apart',
      'recorded_in_lcr',
      'complete',
    ]);
  });

  it('skips high_council_approved for externally-approved callings (Bishop)', () => {
    const next = getNextStatuses('calling', 'presidency_approved', 'Bishop');
    expect(next).toEqual(['interview_assigned']);
  });

  it('keeps high_council_approved for SP+HC-approved callings', () => {
    const next = getNextStatuses('calling', 'presidency_approved', 'Stake Clerk');
    expect(next).toEqual(['high_council_approved']);
  });

  it('walks the release lifecycle in order', () => {
    const path: string[] = ['proposed'];
    while (true) {
      const next = getNextStatuses('release', path[path.length - 1]);
      if (next.length === 0) break;
      path.push(next[0]);
    }
    expect(path).toEqual([
      'proposed',
      'presidency_approved',
      'interview_assigned',
      'released',
      'announcement_approved',
      'sustained',
      'recorded_in_lcr',
      'complete',
    ]);
  });

  it('assigns a release before it can be marked released', () => {
    expect(getNextStatuses('release', 'presidency_approved')).toEqual(['interview_assigned']);
    expect(getNextStatuses('release', 'interview_assigned')).toEqual(['released']);
  });

  it('rolls a release back through its assigned step', () => {
    expect(getPreviousStatus('release', 'released')).toBe('interview_assigned');
    expect(getPreviousStatus('release', 'interview_assigned')).toBe('presidency_approved');
  });

  it('waits for announcement approval between accepted/released and sustained', () => {
    expect(getNextStatuses('calling', 'accepted')).toEqual(['announcement_approved']);
    expect(getNextStatuses('calling', 'announcement_approved')).toEqual(['sustained']);
    expect(getNextStatuses('release', 'released')).toEqual(['announcement_approved']);
    expect(getNextStatuses('release', 'announcement_approved')).toEqual(['sustained']);
    expect(getPreviousStatus('calling', 'announcement_approved')).toBe('accepted');
    expect(getPreviousStatus('release', 'announcement_approved')).toBe('released');
  });
});

describe('getPreviousStatus (calling lifecycle)', () => {
  it('returns null at the very first status', () => {
    expect(getPreviousStatus('calling', 'proposed')).toBeNull();
  });

  it('returns null for an unknown status', () => {
    expect(getPreviousStatus('calling', 'bogus')).toBeNull();
  });

  it('walks the full calling lifecycle backward', () => {
    const path: string[] = ['complete'];
    while (true) {
      const prev = getPreviousStatus('calling', path[path.length - 1]);
      if (!prev) break;
      path.push(prev);
    }
    expect(path).toEqual([
      'complete',
      'set_apart',
      'sustained',
      'announcement_approved',
      'accepted',
      'calling_extended',
      'interview_assigned',
      'high_council_approved',
      'presidency_approved',
      'proposed',
    ]);
  });

  it('skips the never-persisted recorded_in_lcr step when rolling back from complete', () => {
    // advanceStatus() finalizes straight to `complete`, so `recorded_in_lcr`
    // is never a workflow's actual status - rolling back must land on
    // set_apart, not on a status that was never really there.
    expect(getPreviousStatus('calling', 'complete')).toBe('set_apart');
  });

  it('skips high_council_approved for callings that do not need SP+HC approval', () => {
    expect(getPreviousStatus('calling', 'interview_assigned', 'Elders Quorum Secretary')).toBe(
      'presidency_approved',
    );
  });

  it('walks the release lifecycle backward, skipping recorded_in_lcr', () => {
    expect(getPreviousStatus('release', 'complete')).toBe('sustained');
  });
});

describe('hasEnteredFinalizing', () => {
  it('is false before any unit has sustained', () => {
    for (const s of ['proposed', 'accepted', 'released', 'announcement_approved']) {
      expect(hasEnteredFinalizing(s)).toBe(false);
    }
  });

  it('is true from sustained through complete, so a completed calling can be undone', () => {
    for (const s of ['sustained', 'set_apart', 'recorded_in_lcr', 'complete']) expect(hasEnteredFinalizing(s)).toBe(true);
  });
});
