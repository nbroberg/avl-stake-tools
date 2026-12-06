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

describe('setting apart is limited to the handbook\'s callSetApart list', () => {
  it('always lets the presidency set apart', () => {
    expect(maySetApart(presidency, { hcMaySetApart: false })).toBe(true);
    expect(canLogSetApart(presidency, { status: 'sustained', hcMaySetApart: false })).toBe(true);
  });

  it('lets a high councilor set apart only when the calling allows it', () => {
    expect(maySetApart(councilor, { hcMaySetApart: true })).toBe(true);
    expect(maySetApart(councilor, { hcMaySetApart: false })).toBe(false);
    expect(maySetApart(councilor, {})).toBe(false);
  });

  it('keeps the Finalizing window for a high councilor', () => {
    expect(canLogSetApart(councilor, { status: 'sustained', hcMaySetApart: true })).toBe(true);
    expect(canLogSetApart(councilor, { status: 'recorded_in_lcr', hcMaySetApart: true })).toBe(true);
    expect(canLogSetApart(councilor, { status: 'announcement_approved', hcMaySetApart: true })).toBe(false);
    expect(canLogSetApart(councilor, { status: 'sustained', hcMaySetApart: false })).toBe(false);
  });

  it('refuses no one signed in', () => {
    expect(maySetApart(null, { hcMaySetApart: true })).toBe(false);
  });
});
