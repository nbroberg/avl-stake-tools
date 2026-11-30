import { unitByNumber } from './units';
import type {
  Playbook,
  PlaybookAssignment,
  PlaybookInvolvement,
  PlaybookLeader,
  PlaybookLeaderGroup,
  PlaybookResponsibility,
  PlaybookRoleGroup,
  PlaybookStatus,
  PlaybookUnit,
} from '../models/playbook';

/**
 * Pure helpers behind the Playbook page and its Google Doc export. No
 * Angular, no Firestore - everything here takes a Playbook and answers a
 * lookup question, so it's all unit-tested in tests/playbook.test.ts.
 */

export const PLAYBOOK_INVOLVEMENT_LABELS: Record<PlaybookInvolvement, string> = {
  presides: 'Presides',
  lead: 'Lead',
  executes: 'Executes',
  participates: 'Participates',
  coordinates: 'Coordinates',
  support: 'Support',
  logistics: 'Logistics',
  tbd: 'TBD',
};

export const PLAYBOOK_INVOLVEMENT_GROUP: Record<PlaybookInvolvement, PlaybookRoleGroup> = {
  presides: 'oversight',
  lead: 'oversight',
  executes: 'execution',
  participates: 'support',
  support: 'support',
  coordinates: 'logistics',
  logistics: 'logistics',
  tbd: 'unassigned',
};

export const PLAYBOOK_ROLE_GROUP_ORDER: readonly PlaybookRoleGroup[] = [
  'oversight',
  'execution',
  'support',
  'logistics',
  'unassigned',
];

export const PLAYBOOK_ROLE_GROUP_LABELS: Record<PlaybookRoleGroup, string> = {
  oversight: 'Oversight',
  execution: 'Execution',
  support: 'Support',
  logistics: 'Logistics',
  unassigned: 'To be decided',
};

export const PLAYBOOK_STATUS_LABELS: Record<PlaybookStatus, string> = {
  agreed: 'Agreed',
  source: 'From source playbook',
  review: 'Needs review',
};

export const PLAYBOOK_LEADER_GROUP_ORDER: readonly PlaybookLeaderGroup[] = [
  'presidency',
  'office',
  'high_council',
  'organization',
];

export const PLAYBOOK_LEADER_GROUP_LABELS: Record<PlaybookLeaderGroup, string> = {
  presidency: 'Stake Presidency',
  office: 'Stake Office',
  high_council: 'High Council',
  organization: 'Stake Organizations',
};

/** Involvements that make someone an owner of a responsibility. */
const OWNING: ReadonlySet<PlaybookInvolvement> = new Set(['presides', 'lead', 'executes']);

export function leadersById(p: Playbook): Map<string, PlaybookLeader> {
  return new Map(p.leaders.map((l) => [l.id, l]));
}

/** "Lee" - or "Vacant" when the seat is empty. */
export function leaderName(l: PlaybookLeader | undefined): string {
  if (!l) return 'Unknown';
  return l.name.trim() || 'Vacant';
}

/** "Lee · High Councilor", "Harlow · President". */
export function leaderTitle(l: PlaybookLeader | undefined): string {
  if (!l) return 'Unknown';
  return `${leaderName(l)} · ${l.label ?? l.calling}`;
}

/** A unit number's display name, or the raw label for non-unit groups. */
export function playbookUnitLabel(unit: string | undefined): string {
  if (!unit) return '';
  return unitByNumber(unit)?.name ?? unit;
}

export function roleGroupOf(a: PlaybookAssignment): PlaybookRoleGroup {
  return PLAYBOOK_INVOLVEMENT_GROUP[a.involvement];
}

/**
 * Stake Presidency members who share ownership of a responsibility. Two
 * or more is what the source playbook calls "Shared" - derived here
 * rather than stored, so it can never disagree with the assignments.
 */
export function sharedPresidency(r: PlaybookResponsibility, byId: Map<string, PlaybookLeader>): PlaybookLeader[] {
  const out: PlaybookLeader[] = [];
  for (const a of r.assignments) {
    const l = byId.get(a.leaderId);
    if (l?.group === 'presidency' && OWNING.has(a.involvement) && !out.includes(l)) out.push(l);
  }
  return out;
}

export function isShared(r: PlaybookResponsibility, byId: Map<string, PlaybookLeader>): boolean {
  return sharedPresidency(r, byId).length >= 2;
}

/** Flagged for the presidency: an open question, or a role still TBD. */
export function needsReview(r: PlaybookResponsibility): boolean {
  return r.status === 'review' || r.assignments.some((a) => a.involvement === 'tbd');
}

export function unitNeedsReview(u: PlaybookUnit): boolean {
  return u.status === 'review' || !u.presidencyLeaderId || !u.highCouncilorId;
}

/** Categories in the order they first appear in the data. */
export function categoriesInOrder(responsibilities: readonly PlaybookResponsibility[]): string[] {
  const seen: string[] = [];
  for (const r of responsibilities) if (!seen.includes(r.category)) seen.push(r.category);
  return seen;
}

export interface AssignmentGroup {
  group: PlaybookRoleGroup;
  entries: { leader: PlaybookLeader | undefined; assignment: PlaybookAssignment }[];
}

/** A responsibility's assignments bucketed by role group, empty groups dropped. */
export function assignmentsByGroup(
  r: PlaybookResponsibility,
  byId: Map<string, PlaybookLeader>,
): AssignmentGroup[] {
  return PLAYBOOK_ROLE_GROUP_ORDER.map((group) => ({
    group,
    entries: r.assignments
      .filter((a) => roleGroupOf(a) === group)
      .map((assignment) => ({ leader: byId.get(assignment.leaderId), assignment })),
  })).filter((g) => g.entries.length > 0);
}

export interface LeaderResponsibilityGroup {
  group: PlaybookRoleGroup;
  items: { responsibility: PlaybookResponsibility; assignment: PlaybookAssignment }[];
}

/** Everything one leader is assigned, bucketed by role group. */
export function responsibilitiesForLeader(p: Playbook, leaderId: string): LeaderResponsibilityGroup[] {
  return PLAYBOOK_ROLE_GROUP_ORDER.map((group) => ({
    group,
    items: p.responsibilities.flatMap((responsibility) =>
      responsibility.assignments
        .filter((a) => a.leaderId === leaderId && roleGroupOf(a) === group)
        .map((assignment) => ({ responsibility, assignment })),
    ),
  })).filter((g) => g.items.length > 0);
}

/** Units a leader is assigned to, as presidency member or high councilor. */
export function unitsForLeader(p: Playbook, leaderId: string): PlaybookUnit[] {
  return p.units.filter((u) => u.presidencyLeaderId === leaderId || u.highCouncilorId === leaderId);
}

export interface HighCouncilRow {
  leader: PlaybookLeader;
  units: PlaybookUnit[];
  /** Portfolios the councilor executes (their primary assignment). */
  primary: PlaybookResponsibility[];
  /** Portfolios they support. */
  additional: PlaybookResponsibility[];
  /** Presidency member each primary portfolio reports to. */
  reportsTo: PlaybookLeader[];
}

/** One row per high councilor seat, in the order the data lists them. */
export function highCouncilRows(p: Playbook): HighCouncilRow[] {
  const byId = leadersById(p);
  return p.leaders
    .filter((l) => l.group === 'high_council')
    .map((leader) => {
      const mine = (inv: (i: PlaybookInvolvement) => boolean) =>
        p.responsibilities.filter((r) => r.assignments.some((a) => a.leaderId === leader.id && inv(a.involvement)));
      const primary = mine((i) => i === 'executes' || i === 'lead');
      const additional = mine((i) => i === 'support' || i === 'participates' || i === 'tbd').filter(
        (r) => !primary.includes(r),
      );
      const reportsTo: PlaybookLeader[] = [];
      for (const r of primary) {
        for (const l of sharedPresidencyOrLead(r, byId)) if (!reportsTo.includes(l)) reportsTo.push(l);
      }
      return { leader, units: unitsForLeader(p, leader.id), primary, additional, reportsTo };
    });
}

function sharedPresidencyOrLead(r: PlaybookResponsibility, byId: Map<string, PlaybookLeader>): PlaybookLeader[] {
  return r.assignments
    .filter((a) => a.involvement === 'lead' || a.involvement === 'presides')
    .map((a) => byId.get(a.leaderId))
    .filter((l): l is PlaybookLeader => l?.group === 'presidency');
}

/** Case-insensitive match on title, category, notes, handbook and names. */
export function matchesSearch(
  r: PlaybookResponsibility,
  query: string,
  byId: Map<string, PlaybookLeader>,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    r.title,
    r.category,
    r.notes ?? '',
    r.handbook ?? '',
    ...r.assignments.flatMap((a) => {
      const l = byId.get(a.leaderId);
      return [l?.name ?? '', l?.calling ?? '', l?.label ?? '', a.note ?? ''];
    }),
  ]
    .join(' ')
    .toLowerCase();
  return q.split(/\s+/).every((term) => haystack.includes(term));
}

/**
 * Structural problems in a playbook file - dangling leader ids, duplicate
 * keys, empty titles. The data is edited by hand (or by an assistant), so
 * the page surfaces these instead of silently rendering "Unknown".
 */
export function validatePlaybook(p: Playbook): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const l of p.leaders) {
    if (ids.has(l.id)) problems.push(`Duplicate leader id "${l.id}".`);
    ids.add(l.id);
  }
  const rIds = new Set<string>();
  for (const r of p.responsibilities) {
    if (rIds.has(r.id)) problems.push(`Duplicate responsibility id "${r.id}".`);
    rIds.add(r.id);
    if (!r.title.trim()) problems.push(`Responsibility "${r.id}" has no title.`);
    for (const a of r.assignments) {
      if (!ids.has(a.leaderId)) problems.push(`"${r.title}" names unknown leader "${a.leaderId}".`);
      if (!(a.involvement in PLAYBOOK_INVOLVEMENT_GROUP)) {
        problems.push(`"${r.title}" has unknown involvement "${a.involvement}".`);
      }
    }
  }
  for (const u of p.units) {
    for (const id of [u.presidencyLeaderId, u.highCouncilorId]) {
      if (id && !ids.has(id)) problems.push(`Unit "${playbookUnitLabel(u.unit)}" names unknown leader "${id}".`);
    }
  }
  return problems;
}
