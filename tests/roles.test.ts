import { describe, expect, it } from 'vitest';
import { canLogSetApart, maySetApart } from '../src/app/core/roles';
import type { AppUser } from '../src/app/models/types';

const user = (role: AppUser['role']): AppUser => ({
  firebaseUid: role,
  email: `${role}@example.com`,
  displayName: role,
  role,
  active: true,
});
const presidency = user('stake_presidency');
const councilor = user('high_council');
// A stake auxiliary counselor is one a high councilor may set apart; a
// bishop is reserved to the stake presidency.
const hcCalling = { workflowType: 'calling', callingName: 'Stake Relief Society Second Counselor' } as const;
const presidencyCalling = { workflowType: 'calling', callingName: 'Bishop' } as const;

describe('setting apart is limited to the handbook\'s callSetApart list', () => {
  it('always lets the presidency set apart', () => {
    expect(maySetApart(presidency, { ...presidencyCalling, hcMaySetApart: false })).toBe(true);
    expect(canLogSetApart(presidency, { ...presidencyCalling, status: 'sustained', hcMaySetApart: false })).toBe(true);
  });

  it('lets a high councilor set apart only when the stored flag allows it', () => {
    expect(maySetApart(councilor, { ...hcCalling, hcMaySetApart: true })).toBe(true);
    expect(maySetApart(councilor, { ...hcCalling, hcMaySetApart: false })).toBe(false);
  });

  it('falls back to the calling name when a workflow predates the flag', () => {
    expect(maySetApart(councilor, hcCalling)).toBe(true);
    expect(maySetApart(councilor, presidencyCalling)).toBe(false);
  });

  it('never offers a release for setting apart', () => {
    expect(maySetApart(councilor, { ...hcCalling, workflowType: 'release' })).toBe(false);
  });

  it('keeps the Finalizing window for a high councilor', () => {
    expect(canLogSetApart(councilor, { ...hcCalling, status: 'sustained' })).toBe(true);
    expect(canLogSetApart(councilor, { ...hcCalling, status: 'recorded_in_lcr' })).toBe(true);
    expect(canLogSetApart(councilor, { ...hcCalling, status: 'announcement_approved' })).toBe(false);
    expect(canLogSetApart(councilor, { ...presidencyCalling, status: 'sustained' })).toBe(false);
  });

  it('refuses no one signed in', () => {
    expect(maySetApart(null, hcCalling)).toBe(false);
  });
});
