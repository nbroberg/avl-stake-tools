import { getNextStatuses as getNextAdvancementStatuses } from './advancement-status';
import { authoritiesFor } from './calling-authorities';
import { stakeUnits, type StakeUnit } from './units';
import type { AppUser, CallingWorkflow, Person, PriesthoodAdvancementWorkflow } from '../models/types';

/**
 * Whether the person this workflow is about is physically present in
 * `unitNumber` - the only condition under which sustaining and setting
 * apart can happen in the same visit. A ward/branch-level workflow's own
 * `unit` IS where the person is; a stake-wide workflow (no unit of its
 * own, sustained ward-by-ward - see CallingWorkflow.sustainedInUnits)
 * has no such anchor, so it falls back to the person's home unit on the
 * roster.
 */
export function isPersonPresentInUnit(
  workflow: Pick<CallingWorkflow, 'unit'>,
  person: Pick<Person, 'unit'> | null,
  unitNumber: string,
): boolean {
  if (workflow.unit) return workflow.unit === unitNumber;
  return person?.unit === unitNumber;
}

/**
 * Every unit number this workflow needs a sustaining vote from - its own
 * unit for a ward/branch workflow, every stake unit for a stake-wide one.
 * Shared by needsSustainingIn/completesSustaining below and by
 * CallingsService.markAllUnitsSustained.
 */
export function requiredUnitsFor(workflow: Pick<CallingWorkflow, 'unit'>): readonly string[] {
  return workflow.unit ? [workflow.unit] : stakeUnits().map((u) => u.number);
}

/**
 * True once every required unit has sustained - see requiredUnitsFor.
 *
 * A ward/branch workflow (has its own `unit`) that has already reached
 * `sustained` or a later status is treated as fully sustained even if
 * `sustainedInUnits` doesn't list its unit: `sustainedInUnits` wasn't
 * tracked for ward/branch workflows before Finalizing was added, so a
 * workflow that reached `sustained` under the old single-step model (that
 * transition WAS its one required unit's vote) has nothing to backfill.
 * New ward/branch writes populate `sustainedInUnits` too (see
 * CallingsService.advanceStatus's `sustainsOwnUnit`), so this fallback
 * only matters for that pre-existing data - it never overrides a real
 * `false` for a stake-wide workflow, which has no such status shortcut.
 */
export function isFullySustained(
  workflow: Pick<CallingWorkflow, 'unit' | 'sustainedInUnits'> & { status?: string },
): boolean {
  if (
    workflow.unit &&
    (workflow.status === 'sustained' ||
      workflow.status === 'set_apart' ||
      workflow.status === 'recorded_in_lcr' ||
      workflow.status === 'complete')
  ) {
    return true;
  }
  const done = new Set(workflow.sustainedInUnits ?? []);
  return requiredUnitsFor(workflow).every((u) => done.has(u));
}

/**
 * True while a workflow still needs at least one more unit's sustaining
 * vote - drives the Units page's "Needs sustaining" list. `status` being
 * `announcement_approved` means it's cleared to present but no unit has
 * sustained it yet (`accepted`/`released` - still waiting on that
 * approval - are deliberately NOT included; see core/announcement.ts);
 * `sustained`
 * now covers the whole Finalizing window from the first unit's vote
 * onward (see calling-status.ts), so this also has to check
 * `isFullySustained` directly rather than relying on `status` alone -
 * a stake-wide workflow can sit at `sustained` for a long time while
 * only some units have reported.
 */
export function needsSustaining(workflow: CallingWorkflow): boolean {
  if (workflow.status === 'announcement_approved') return true;
  if (workflow.status !== 'sustained') return false;
  return !isFullySustained(workflow);
}

/**
 * True for a workflow currently in Finalizing (or, for a stake-wide one,
 * still sustaining) that hasn't been set apart yet. Deliberately not
 * gated on full sustaining or on LCR recording - either can happen in
 * either order once Finalizing has begun (`status` is `sustained` or
 * `recorded_in_lcr`; `set_apart`/`complete` already mean it happened).
 */
export function needsSetApart(workflow: CallingWorkflow): boolean {
  return (
    workflow.workflowType === 'calling' &&
    (workflow.status === 'sustained' || workflow.status === 'recorded_in_lcr') &&
    !workflow.setApartDate
  );
}

/** Who the presidency has asked to set this person apart, or null. */
export function setApartAssignee(workflow: Pick<CallingWorkflow, 'setApartAssignedTo'>): string | null {
  return workflow.setApartAssignedTo?.trim() || null;
}

/**
 * Whether a high councilor is among those authorized to set apart for
 * this calling (Handbook 30.8 - see calling-authorities.ts's
 * `callSetApart`). Bishops, stake presidency counselors and the like are
 * set apart by the stake presidency only. Evaluated once, when a
 * workflow is created, and stored as CallingWorkflow.hcMaySetApart.
 */
export function highCouncilMaySetApart(callingName: string): boolean {
  return authoritiesFor(callingName)?.callSetApart.includes('high_councilor') ?? false;
}

/**
 * Whether a high councilor may set apart for this workflow: the stored
 * `hcMaySetApart` flag when it has one, or - for a workflow created
 * before the flag existed - the same handbook rule worked out from its
 * calling name. Releases have no setting apart. Every high council
 * set-apart check in the app goes through this.
 */
export function hcMaySetApartFor(
  workflow: Pick<CallingWorkflow, 'workflowType' | 'callingName' | 'hcMaySetApart'>,
): boolean {
  if (workflow.workflowType === 'release') return false;
  return workflow.hcMaySetApart ?? highCouncilMaySetApart(workflow.callingName);
}

/**
 * A setting apart waiting on `user` specifically - needsSetApart, and the
 * presidency assigned it to them. Name-matched against displayName, the
 * same best-effort match the interview assignment uses.
 */
export function isSetApartAssignedTo(workflow: CallingWorkflow, user: Pick<AppUser, 'displayName'> | null): boolean {
  if (!user || !needsSetApart(workflow)) return false;
  return setApartAssignee(workflow) === user.displayName.trim();
}

/**
 * A setting apart nobody has been assigned yet that a high councilor is
 * authorized to perform - the high council's "opportunities" list.
 */
export function isOpenSetApartForHighCouncil(workflow: CallingWorkflow): boolean {
  return needsSetApart(workflow) && !setApartAssignee(workflow) && hcMaySetApartFor(workflow);
}

/**
 * True for a workflow in Finalizing that hasn't been marked recorded in
 * LCR yet - the LCR Recording page's worklist.
 *
 * Gated on `recordedDate`, not on `status`, for the same reason
 * needsSetApart is gated on `setApartDate`. Status beyond `sustained` is
 * *derived* from full sustaining: calling-status.ts's nextStatus returns
 * `sustained` whenever `fullySustained` is false, no matter what else is
 * true, so a stake-wide workflow that HAS been recorded still reports
 * `sustained` until the last unit votes. `recordedDate` is the fact
 * itself and is stamped either way - it's what the detail page branches
 * on too. Keying the worklist off status instead left a recorded
 * partially-sustained workflow matching neither this nor
 * isRecordedNotComplete, so it sat in the worklist permanently and
 * re-stamped its date on every click.
 */
export function needsLcrRecording(workflow: CallingWorkflow): boolean {
  return (
    (workflow.status === 'sustained' || workflow.status === 'set_apart') &&
    !workflow.recordedDate
  );
}

/**
 * Recorded in LCR but not yet closed - the LCR Recording page's undo
 * shelf, and the exact complement of needsLcrRecording within Finalizing.
 * The `status` arm is kept alongside the `recordedDate` one so a legacy
 * doc that reached `recorded_in_lcr` before recordedDate was written
 * still appears.
 */
export function isRecordedNotComplete(workflow: CallingWorkflow): boolean {
  if (workflow.status === 'complete') return false;
  return workflow.status === 'recorded_in_lcr' || !!workflow.recordedDate;
}

/**
 * True for a priesthood advancement approved for announcement and not yet
 * sustained - the Units page's advancement sustainings. One vote, in the
 * brother's own unit (see isPersonPresentInUnit).
 */
export function advancementNeedsSustaining(workflow: Pick<PriesthoodAdvancementWorkflow, 'status'>): boolean {
  return workflow.status === 'announcement_approved';
}

/** True for a priesthood advancement currently one step away from ordination
 *  - that is, already sustained. */
export function needsOrdination(workflow: PriesthoodAdvancementWorkflow): boolean {
  return getNextAdvancementStatuses(workflow.status).includes('ordained');
}

/**
 * Whether a workflow still needs sustaining specifically in `unitNumber` -
 * a ward/branch workflow needs it only in its own unit; a stake-wide one
 * needs it in any unit that hasn't signed off yet.
 */
export function needsSustainingIn(
  workflow: Pick<CallingWorkflow, 'unit' | 'sustainedInUnits'>,
  unitNumber: string,
): boolean {
  return workflow.unit
    ? workflow.unit === unitNumber
    : !(workflow.sustainedInUnits ?? []).includes(unitNumber);
}

/**
 * Whether marking `unitNumber` finishes the sustaining. A ward/branch
 * workflow has no checklist - its one unit always finishes it. A
 * stake-wide workflow finishes only once every unit in the stake has
 * signed off, this one included.
 */
export function completesSustaining(
  workflow: Pick<CallingWorkflow, 'unit' | 'sustainedInUnits'>,
  unitNumber: string,
): boolean {
  if (workflow.unit) return true;
  return isFullySustained({ ...workflow, sustainedInUnits: [...(workflow.sustainedInUnits ?? []), unitNumber] });
}

/**
 * Whether sustaining and setting apart can be folded into one action for
 * this workflow during a visit to `unitNumber` - whenever that visit
 * puts the visitor in the same room as the person being set apart.
 * Setting apart no longer has to wait for every stake unit to have
 * sustained the calling first - it can happen any time once Finalizing
 * has begun (see needsSetApart), so this doesn't require `unitNumber` to
 * be the *completing* unit anymore, just the person's own unit. Releases
 * never combine - there's no set-apart phase to fold into their
 * sustaining (their `sustained` status is a vote of thanks, not a calling
 * to finish extending), so this is false for them regardless of unit.
 */
export function canCombineSustainAndSetApart(
  workflow: Pick<CallingWorkflow, 'workflowType' | 'unit' | 'sustainedInUnits'>,
  person: Pick<Person, 'unit'> | null,
  unitNumber: string,
): boolean {
  return workflow.workflowType === 'calling' && isPersonPresentInUnit(workflow, person, unitNumber);
}

export interface UnitOutstanding {
  unit: StakeUnit;
  sustainings: number;
  releases: number;
  setApart: number;
  ordinations: number;
}

/**
 * Stake-wide summary of what's outstanding per unit - the dashboard's
 * bird's-eye view of the same four buckets the Sunday page shows for one
 * unit at a time. `peopleById` is only needed to resolve a stake-wide
 * workflow's person to their home unit for the setApart/ordinations counts
 * (see isPersonPresentInUnit); ward/branch workflows never need it.
 */
export function outstandingByUnit(
  workflows: readonly CallingWorkflow[],
  advancementWorkflows: readonly PriesthoodAdvancementWorkflow[],
  peopleById: ReadonlyMap<string, Person>,
  /** Narrows what counts - the Units page passes the high council's
   *  announcement window (core/announcement.ts) so a councilor's counts
   *  match the lists they'll actually see. Counts everything if omitted. */
  shown: (w: { status: string; announceOn?: string }) => boolean = () => true,
): UnitOutstanding[] {
  return stakeUnits().map((unit) => {
    let sustainings = 0;
    let releases = 0;
    let setApart = 0;
    let ordinations = 0;
    for (const w of workflows) {
      if (!shown(w)) continue;
      if (needsSustaining(w) && needsSustainingIn(w, unit.number)) {
        if (w.workflowType === 'release') releases++;
        else sustainings++;
      }
      if (needsSetApart(w) && isPersonPresentInUnit(w, peopleById.get(w.personId) ?? null, unit.number)) {
        setApart++;
      }
    }
    for (const w of advancementWorkflows) {
      if (!shown(w)) continue;
      const present = isPersonPresentInUnit(w, peopleById.get(w.personId) ?? null, unit.number);
      if (advancementNeedsSustaining(w) && present) sustainings++;
      if (needsOrdination(w) && isPersonPresentInUnit(w, peopleById.get(w.personId) ?? null, unit.number)) {
        ordinations++;
      }
    }
    return { unit, sustainings, releases, setApart, ordinations };
  });
}
