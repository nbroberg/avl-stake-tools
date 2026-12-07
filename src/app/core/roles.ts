import type { AppUser, CallingWorkflow, Role } from '../models/types';
import { hcMaySetApartFor } from './sunday-visit';

/**
 * UX-only role helpers. Firestore Security Rules (see firestore.rules) are
 * the actual authorization boundary - these helpers exist only to hide UI
 * that would fail against the rules anyway, keeping the app coherent for
 * whoever is signed in. Never gate anything security-critical on these.
 */

export function hasRole(user: AppUser | null, roles: Role[]): boolean {
  if (!user || !user.active) return false;
  return roles.includes(user.role);
}

export function isPresidency(user: AppUser | null): boolean {
  return hasRole(user, ['stake_presidency']);
}

export function isHighCouncil(user: AppUser | null): boolean {
  return hasRole(user, ['high_council']);
}

/** Only the presidency can propose new calling/release workflows. */
export function canCreateWorkflow(user: AppUser | null): boolean {
  return isPresidency(user);
}

/** Only the presidency can edit workflow notes. */
export function canEditNotes(user: AppUser | null): boolean {
  return isPresidency(user);
}

/** Only the presidency can delete a calling/release/advancement workflow. */
export function canDeleteWorkflow(user: AppUser | null): boolean {
  return isPresidency(user);
}

/** Only the presidency can roll a workflow back a step - see canAdvanceStatus. */
export function canRollbackStatus(user: AppUser | null): boolean {
  return isPresidency(user);
}

/**
 * Whether the caller may advance a workflow from `from` to `to`.
 * - Presidency: any legal transition.
 * - High Council: presidency_approved -> high_council_approved (their
 *   vote), and the sustaining/setting-apart/ordaining steps a councilor
 *   performs in person while visiting a unit on a Sunday -
 *   announcement_approved -> sustained, announcement_approved -> set_apart
 *   (sustained and set apart in the same visit), sustained -> sustained
 *   (recording one more unit's vote on a stake-wide calling that's
 *   already partway through Finalizing - status doesn't change until
 *   every unit has weighed in, see core/sunday-visit.ts's
 *   isFullySustained), sustained -> set_apart (set apart on a later
 *   visit), and for a priesthood advancement announcement_approved ->
 *   sustained followed by sustained -> ordained, performed the same way. Nobody advances INTO
 *   `announcement_approved` this way - that's only ever the presidency's
 *   "Approve all" (see core/announcement.ts), never a per-item step. See core/sunday-visit.ts for
 *   the presence rule that decides which of those a given workflow is
 *   eligible for.
 * The legality of `from -> to` itself is checked separately via
 * getNextStatuses(); this helper only enforces the ROLE-based scoping.
 */
export function canAdvanceStatus(
  user: AppUser | null,
  from: string,
  to: string,
): boolean {
  // Approval for announcement is never a per-item step - see
  // canApproveAnnouncements and core/announcement.ts.
  if (to === 'announcement_approved') return false;
  if (isPresidency(user)) return true;
  if (isHighCouncil(user)) {
    if (from === 'presidency_approved' && to === 'high_council_approved') return true;
    if (from === 'announcement_approved' && (to === 'sustained' || to === 'set_apart')) return true;
    // `sustained -> ordained` is a priesthood advancement; the others are
    // callings (another unit's vote, or setting apart on a later visit).
    if (from === 'sustained' && (to === 'sustained' || to === 'set_apart' || to === 'ordained')) {
      return true;
    }
  }
  return false;
}

/**
 * Only the presidency can approve items for announcement - and only all at
 * once, from the Announcements page (canAdvanceStatus refuses the step
 * one item at a time).
 */
export function canApproveAnnouncements(user: AppUser | null): boolean {
  return isPresidency(user);
}

/** Only the presidency can bulk-mark every outstanding unit sustained. */
export function canMarkAllUnitsSustained(user: AppUser | null): boolean {
  return isPresidency(user);
}

/**
 * Whether the caller may log (or undo) that a calling was set apart.
 * Presidency always; a High Councilor only for a calling the handbook
 * lets them set apart (`hcMaySetApart`), and only once Finalizing has begun -
 * `status` is `sustained` (sustaining under way, possibly not full yet)
 * or `recorded_in_lcr` (already recorded, awaiting this) - matching the
 * same window core/sunday-visit.ts's needsSetApart offers it in.
 */
export function canLogSetApart(
  user: AppUser | null,
  workflow: Pick<CallingWorkflow, 'status' | 'workflowType' | 'callingName' | 'hcMaySetApart'>,
): boolean {
  if (isPresidency(user)) return true;
  return (
    isHighCouncil(user) &&
    hcMaySetApartFor(workflow) &&
    (workflow.status === 'sustained' || workflow.status === 'recorded_in_lcr')
  );
}

/**
 * Whether the caller may set this person apart at all, ignoring status -
 * the presidency always may; a high councilor only for callings Handbook
 * 30.8 lets them set apart (see CallingWorkflow.hcMaySetApart).
 * firestore.rules enforces the same thing on every set-apart write.
 */
export function maySetApart(
  user: AppUser | null,
  workflow: Pick<CallingWorkflow, 'workflowType' | 'callingName' | 'hcMaySetApart'>,
): boolean {
  if (isPresidency(user)) return true;
  return isHighCouncil(user) && hcMaySetApartFor(workflow);
}

/** Alias for canLogSetApart - undoing a set-apart log uses the same eligibility. */
export const canUndoSetApart = canLogSetApart;

/** Only the presidency can mark (or undo marking) a calling recorded in LCR. */
export function canRecordInLcr(user: AppUser | null): boolean {
  return isPresidency(user);
}

/** Alias for canRecordInLcr - undoing a recorded mark uses the same eligibility. */
export const canUndoRecordInLcr = canRecordInLcr;

/**
 * Only the presidency can undo a ward/branch workflow's sustaining vote -
 * the one path that rolls a workflow all the way back out of Finalizing to
 * `announcement_approved` (see CallingsService.unmarkUnitSustained /
 * statusAfterRemovingUnits), for a mis-click or a test record entered by
 * mistake. Not available to High Council: their own sustaining rights (via
 * a Sunday unit visit - see isHighCouncilMarkSustainedUnit /
 * isHighCouncilSustain in firestore.rules) only ever move a workflow
 * forward, never back, so this mirrors that boundary rather than widening
 * it.
 */
export function canUndoUnitSustain(user: AppUser | null): boolean {
  return isPresidency(user);
}
