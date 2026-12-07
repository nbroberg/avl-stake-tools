import type { Timestamp } from 'firebase/firestore';

/**
 * POC role model. Two roles only:
 * - stake_presidency: full read/write on the calling workflow.
 * - high_council: read everything, and may only advance
 *   presidency_approved -> high_council_approved.
 *
 * Firestore Security Rules (see firestore.rules) are the authoritative
 * enforcement point for both. The helpers in core/roles.ts are UX only.
 */
export type Role = 'stake_presidency' | 'high_council';

export const ALL_ROLES: Role[] = ['stake_presidency', 'high_council'];

export const ROLE_LABELS: Record<Role, string> = {
  stake_presidency: 'Stake Presidency',
  high_council: 'High Council',
};

/** users/{firebaseUid} - the application's own authorization record. */
export interface AppUser {
  firebaseUid: string;
  email: string;
  displayName: string;
  role: Role;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/**
 * people/{slug} - minimal local record, NOT a membership record mirror.
 *
 * The Firestore document id is a slug derived from Full Name + Birth
 * Year (e.g., `john-andrew-smith-1970`). Church-issued MRN would
 * be the truly-stable identity, but LCR's copy-paste flow doesn't
 * expose MRN reliably; Full Name changes rarely (marriage/legal
 * change), Birth Year never, so together they are stable enough for
 * a stake's population where same-name-same-year collisions are
 * astronomically unlikely.
 *
 * Only the four narrow fields (name/unit/email/phone), a lightweight
 * `birthYear` (integer, no day/month), and the callings cell (both as
 * canonicalized in-scope roles and as LCR's own text) ever land here -
 * not any of the other sensitive membership data (full birthdate,
 * ordinances, priesthood office history, marriage/sealing status,
 * etc.) that an unfiltered LCR export would carry.
 */
export interface Person {
  /** Slug from Full Name + Birth Year - same as the document id. */
  id: string;
  /**
   * Display name. Comes from LCR's Preferred Name (falls back to
   * Full Name if Preferred Name isn't set). Changes freely - purely
   * cosmetic, never used for identity.
   */
  name: string;
  /**
   * Full legal name from LCR, normalized to "First Last" order.
   * Used together with birthYear to derive the doc id `id`; keep
   * both fields on the doc so a later reconciliation (e.g., after
   * a name change) can match by original identity source without
   * re-parsing the slug.
   */
  fullName: string;
  /** Year only (integer). Day/month is deliberately not stored. */
  birthYear: number;
  /**
   * Church-issued unit number (stored as a string id, not the display
   * name). See core/units.ts for the vocabulary and unitLabel() to
   * resolve to a human name.
   */
  unit: string;
  email?: string;
  phone?: string;
  /**
   * LCR "Priesthood office" column. Populated by the roster import when
   * the LCR custom report includes that column. One of "Deacon",
   * "Teacher", "Priest", "Elder", "High Priest", "Bishop", "Patriarch",
   * or the empty string (women, unordained males). Used to filter the
   * person dropdown when creating a workflow for a calling with a
   * priesthood-office requirement (see core/calling-authorities.ts).
   */
  priesthoodOffice?: string;
  /**
   * In-scope calling roles this person currently holds, canonicalized
   * to the tracked vocabulary. Populated by the LCR import; drives the
   * /scope report and all workflow eligibility/holder-lookup logic
   * (core/calling-authorities.ts), which needs exact-match role names
   * to work against. Not the full picture of what this person serves
   * in - see `allCallings`.
   */
  callings?: string[];
  /**
   * Every calling in the person's LCR callings cell, in-scope or not,
   * as LCR's own text (Primary Teacher, Ward Missionary, Relief
   * Society President, ...). Populated by the LCR import alongside
   * `callings`. This is what "does this person currently serve in
   * anything" checks against (see
   * calling-authorities.requiresExistingCalling) - `callings` alone
   * can't answer that, since it only ever sees the narrow tracked
   * vocabulary. Not canonicalized, so don't match against it by exact
   * role name the way `callings` is used.
   */
  allCallings?: string[];
  /**
   * When each of the above callings was sustained, as an ISO date
   * string (YYYY-MM-DD). Populated when the LCR export includes the
   * "Callings with Date Sustained" variant. Missing entries mean LCR
   * didn't supply the date for that role; callings not in this map
   * still show up in `callings` and render on /scope without a
   * time-in-calling display.
   */
  sustainedAt?: Record<string, string>;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CallingWorkflowType = 'calling' | 'release';

export type CallingStatus =
  | 'proposed'
  | 'presidency_approved'
  | 'high_council_approved'
  | 'interview_assigned'
  | 'calling_extended'
  | 'accepted'
  | 'announcement_approved'
  | 'sustained'
  | 'set_apart'
  | 'recorded_in_lcr'
  | 'complete';

export type ReleaseStatus =
  | 'proposed'
  | 'presidency_approved'
  // Same literal (and the same assignedTo field) as a calling's interview
  // step, so the Assignments page and CallingsService.advanceStatus/
  // rollbackStatus handle both workflow types without a special case.
  | 'interview_assigned'
  // Legacy: no longer in RELEASE_STATUS_ORDER (Released now records the
  // release being extended). Kept so older history entries still label.
  | 'release_extended'
  | 'released'
  | 'announcement_approved'
  | 'sustained'
  | 'recorded_in_lcr'
  | 'complete';

export const CALLING_STATUS_ORDER: CallingStatus[] = [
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
];

export const RELEASE_STATUS_ORDER: ReleaseStatus[] = [
  'proposed',
  'presidency_approved',
  'interview_assigned',
  'released',
  'announcement_approved',
  'sustained',
  'recorded_in_lcr',
  'complete',
];

export const CALLING_STATUS_LABELS: Record<CallingStatus, string> = {
  proposed: 'Proposed',
  presidency_approved: 'Stake Presidency Approved',
  high_council_approved: 'High Council Approved',
  interview_assigned: 'Interview Assigned',
  calling_extended: 'Interview / Calling Extended',
  accepted: 'Accepted',
  announcement_approved: 'Approved for Announcement',
  sustained: 'Sustained',
  set_apart: 'Set Apart',
  recorded_in_lcr: 'Recorded in LCR',
  complete: 'Complete',
};

export const RELEASE_STATUS_LABELS: Record<ReleaseStatus, string> = {
  proposed: 'Proposed',
  presidency_approved: 'Stake Presidency Approved',
  interview_assigned: 'Release Assigned',
  release_extended: 'Release Extended',
  released: 'Released',
  announcement_approved: 'Approved for Announcement',
  sustained: 'Sustained (Thanks)',
  recorded_in_lcr: 'Recorded in LCR',
  complete: 'Complete',
};

/** callingWorkflows/{id} */
export interface CallingWorkflow {
  id: string;
  workflowType: CallingWorkflowType;
  personId: string;
  personName: string; // denormalized for list display
  callingName: string;
  /**
   * Church-issued unit number - see core/units.ts and unitLabel().
   * Omitted for stake-level callings (Stake Presidency, High Council,
   * Patriarch, stake auxiliaries), which don't belong to a ward or branch.
   */
  unit?: string;
  status: CallingStatus | ReleaseStatus;
  /**
   * Church-issued unit numbers where a stake-level calling (or release)
   * has already been sustained. Only meaningful when `unit` is omitted -
   * a stake calling has no stake conference to sustain it at, so it's
   * sustained ward-by-ward as the presidency visits each unit. The
   * workflow's `status` moves to `sustained` as soon as this covers ONE
   * unit (entering Finalizing - see core/calling-status.ts's
   * DATE_FIELD_BY_STATUS and callings.service.ts's recomputeStatus), and
   * is considered fully sustained once it covers every unit in
   * stakeUnits() (see core/units.ts and core/sunday-visit.ts's
   * requiredUnitsFor). Ward/branch-level callings need only their own
   * unit's sustaining vote, which the plain status transition already
   * captures - this field stays unused for those.
   */
  sustainedInUnits?: string[];
  /**
   * Subset of `sustainedInUnits` added via the Stake Presidency's "Mark
   * all units sustained" bulk action (see
   * CallingsService.markAllUnitsSustained) rather than self-reported by
   * a unit through the ordinary checklist. Lets the UI show "Marked by
   * Stake Presidency" next to those units and lets
   * undoMarkAllUnitsSustained() undo exactly the units that action
   * added, without touching a unit that separately self-reported. A
   * unit is removed from this array (but stays in `sustainedInUnits`)
   * the moment it's genuinely self-reported afterward - see
   * markUnitSustained().
   */
  sustainedByPresidencyUnits?: string[];
  proposedDate?: Timestamp;
  presidencyApprovedDate?: Timestamp;
  highCouncilApprovedDate?: Timestamp;
  interviewAssignedDate?: Timestamp;
  extendedDate?: Timestamp;
  acceptedDate?: Timestamp;
  /**
   * Announcement approval - see core/announcement.ts. The stake presidency
   * approves everything waiting at once ("Approve all" on the
   * Announcements page); each item approved in that one action shares an
   * `announcementBatchId`, so the batch can be undone together while
   * nothing in it has moved on yet. `announceOn` is the target Sunday as a
   * plain stake-local date (YYYY-MM-DD) - deliberately not a Timestamp,
   * so no time zone conversion can shift it to Saturday. It only shapes
   * the high council's Sunday list (shown from the Monday before, actionable
   * from that Sunday); the presidency can record a sustaining any time.
   * All three are absent on workflows that were already past this stage
   * when it was introduced.
   */
  announcementApprovedDate?: Timestamp;
  announceOn?: string;
  announcementBatchId?: string;
  sustainedDate?: Timestamp;
  setApartDate?: Timestamp;
  recordedDate?: Timestamp;
  completedDate?: Timestamp;
  /**
   * Presidency member (or clerk) responsible for conducting the interview
   * and extending the calling. Set when the workflow advances to
   * `interview_assigned`. The Interview Assigned dropdown is filtered to
   * people who satisfy the calling's `callSetApart` authorities (see
   * core/calling-authorities.ts).
   */
  assignedTo?: string;
  /**
   * Presidency member or high councilor who set the person apart. Set
   * when the workflow advances to `set_apart`. The dropdown is filtered
   * to the same authorities as `assignedTo`. Optional (older workflows
   * completed without capturing this field).
   */
  setApartBy?: string;
  /**
   * Presidency member or high councilor the stake presidency has asked to
   * set the person apart - assigned ahead of time, unlike `setApartBy`,
   * which records who actually did it. A plain display name chosen from
   * the same eligible list as `assignedTo` (matched against the signed-in
   * user's displayName, like `assignedTo`). Only the presidency writes it;
   * it stays on the document after the setting apart is logged, as a
   * record of who was asked.
   */
  setApartAssignedTo?: string;
  /**
   * Whether a high councilor may set this person apart - true only when
   * Handbook 30.8 lists high councilors among those who call and set
   * apart for this calling (calling-authorities.ts's `callSetApart`).
   * Worked out once from `callingName` when the workflow is created (the
   * name never changes afterwards) and stored, like `hcVisible`, because
   * firestore.rules can't read the handbook table but can read a field:
   * every high council set-apart write requires it to be true. Absent on
   * workflows created before it existed: the app then works it out from
   * `callingName` instead (see sunday-visit.ts's hcMaySetApartFor), and
   * the rules allow it - there's no backfill.
   */
  hcMaySetApart?: boolean;
  /**
   * UIDs of High Council members who have voted to approve this workflow
   * while it sits at `presidency_approved`. Populated via arrayUnion by
   * each HC member individually; presidency and HC both use size vs
   * `hcRequired` to decide whether the workflow can advance.
   *
   * A member may withdraw while the workflow is still at
   * `presidency_approved`; once it advances, votes are locked.
   */
  hcApprovalUids?: string[];
  /**
   * UIDs of High Council members who have registered a concern rather
   * than approving. A concern never blocks the arithmetic — one member
   * cannot veto a calling — but it does block the high council's own
   * quorum-advance path, so an unresolved concern has to be talked
   * through and cleared, or overridden deliberately by the presidency.
   *
   * Mutually exclusive with `hcApprovalUids` per member, enforced in
   * firestore.rules rather than only in the UI.
   */
  hcConcernUids?: string[];
  /**
   * How many HC approvals this workflow needs before advancing to
   * high_council_approved. Snapshotted at create time so mid-vote
   * changes to the quorum constants don't move the goalposts.
   */
  hcRequired?: number;
  /**
   * Whether a high councilor may read this workflow at all - see
   * core/hc-visibility.ts. Set on every status change; firestore.rules
   * only serves high councilors documents where this is true. Missing on
   * documents written before it existed until the backfill runs.
   */
  hcVisible?: boolean;
  notes?: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/**
 * What a history entry records, beyond the status it was written
 * against. Absent on plain status transitions; set on the high council
 * actions so the detail view can fold the trail back into "who currently
 * approves" without parsing note text.
 */
export type HistoryEntryKind =
  | 'hc_approval'
  | 'hc_withdrawal'
  | 'hc_concern'
  | 'hc_concern_cleared';

/** callingWorkflows/{id}/history/{historyId} - audit trail */
export interface CallingStatusHistoryEntry {
  id: string;
  status: string;
  changedBy: string;
  changedByName: string;
  changedAt?: Timestamp;
  note?: string;
  kind?: HistoryEntryKind;
}

/**
 * Priesthood advancement: Priest -> Elder, or Elder -> High Priest. Per
 * stake direction, the bishop is not part of this app's flow (for now) -
 * only the stake presidency proposes/approves and the high council votes,
 * the same pairing that already reviews stake-level callings. There is no
 * bishop-side interview/extend/accept/set-apart phase, so this is a
 * shorter ladder than CallingWorkflow's. Like a calling, it's approved
 * for announcement, then sustained, before the ordination.
 */
export type PriesthoodAdvancementType = 'priest_to_elder' | 'elder_to_high_priest';

export const ADVANCEMENT_OFFICES: Record<
  PriesthoodAdvancementType,
  { from: string; to: string }
> = {
  priest_to_elder: { from: 'Priest', to: 'Elder' },
  elder_to_high_priest: { from: 'Elder', to: 'High Priest' },
};

export const ADVANCEMENT_TYPE_LABELS: Record<PriesthoodAdvancementType, string> = {
  priest_to_elder: 'Priest → Elder',
  elder_to_high_priest: 'Elder → High Priest',
};

export type AdvancementStatus =
  | 'proposed'
  | 'presidency_approved'
  | 'high_council_approved'
  | 'announcement_approved'
  | 'sustained'
  | 'ordained'
  | 'recorded_in_lcr'
  | 'complete';

export const ADVANCEMENT_STATUS_ORDER: AdvancementStatus[] = [
  'proposed',
  'presidency_approved',
  'high_council_approved',
  'announcement_approved',
  'sustained',
  'ordained',
  'recorded_in_lcr',
  'complete',
];

export const ADVANCEMENT_STATUS_LABELS: Record<AdvancementStatus, string> = {
  proposed: 'Proposed',
  presidency_approved: 'Stake Presidency Approved',
  high_council_approved: 'High Council Approved',
  announcement_approved: 'Approved for Announcement',
  sustained: 'Sustained',
  ordained: 'Ordained',
  recorded_in_lcr: 'Recorded in LCR',
  complete: 'Complete',
};

/** priesthoodAdvancements/{id} */
export interface PriesthoodAdvancementWorkflow {
  id: string;
  advancementType: PriesthoodAdvancementType;
  personId: string;
  personName: string; // denormalized for list display
  /** Ward or branch unit number; omitted for a stake-level record. */
  unit?: string;
  status: AdvancementStatus;
  proposedDate?: Timestamp;
  presidencyApprovedDate?: Timestamp;
  highCouncilApprovedDate?: Timestamp;
  /** Same semantics as on CallingWorkflow - see core/announcement.ts. */
  announcementApprovedDate?: Timestamp;
  announceOn?: string;
  announcementBatchId?: string;
  /** When the brother was presented and sustained, before ordination -
   *  one vote, in his own unit (no per-unit checklist like a stake-level
   *  calling has). */
  sustainedDate?: Timestamp;
  ordainedDate?: Timestamp;
  recordedDate?: Timestamp;
  completedDate?: Timestamp;
  /** Display name of who performed the ordination. Set when the workflow
   *  advances to `ordained`; optional, free text - there's no fixed
   *  authority list for this the way calling-authorities.ts has one for
   *  callings. */
  ordainedBy?: string;
  /**
   * UIDs of High Council members who have voted to approve this workflow
   * while it sits at `presidency_approved`. Same semantics as
   * CallingWorkflow.hcApprovalUids - see core/hc-vote.ts.
   */
  hcApprovalUids?: string[];
  /** Same semantics as CallingWorkflow.hcConcernUids. */
  hcConcernUids?: string[];
  /** Snapshotted quorum threshold - see core/quorum.ts. */
  hcRequired?: number;
  /**
   * Whether a high councilor may read this workflow at all - see
   * core/hc-visibility.ts. Set on every status change; firestore.rules
   * only serves high councilors documents where this is true. Missing on
   * documents written before it existed until the backfill runs.
   */
  hcVisible?: boolean;
  notes?: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** priesthoodAdvancements/{id}/history/{historyId} - audit trail */
export interface AdvancementHistoryEntry {
  id: string;
  status: string;
  changedBy: string;
  changedByName: string;
  changedAt?: Timestamp;
  note?: string;
  kind?: HistoryEntryKind;
}

/**
 * rosterSync/status - a single singleton doc flagging whether the
 * Firestore `people` roster is known to be behind LCR. There's no live
 * connection between this app and LCR (see core/roster-sync.ts), so this
 * is presidency-acknowledged, not auto-detected: recording a workflow in
 * LCR sets `pending: true`; the presidency clears it once they've re-run
 * the roster sync/import.
 */
export interface RosterSyncStatus {
  pending: boolean;
  lastRecordedAt?: Timestamp;
  lastRecordedBy?: string;
  clearedAt?: Timestamp;
  clearedBy?: string;
  clearedByName?: string;
}
