/**
 * The stake leadership playbook - a quick reference for who owns what.
 *
 * Read-only in the app. The data is maintained outside the app (edited as
 * a structured file and loaded as a whole), so there are no per-field
 * writes, no history subcollection and no editor UI. The app's job is
 * fast lookup by responsibility, leader and unit, plus printing and a
 * clipboard export for the Google Doc the wider stake reads.
 *
 * Responsibilities point at LEADERS, and a leader is a calling seat
 * (`calling`) with its current holder's name attached in one place. When a
 * calling changes hands, only that one leader entry changes - every
 * responsibility, unit and portfolio follows. High councilors all share
 * one calling title, so each gets their own leader entry (one per seat).
 *
 * See docs/playbook-data.md for the file format.
 */

/**
 * How a leader is involved in a responsibility. These are the words the
 * presidency already uses in its playbook; each one falls into one of
 * four broader role groups (see PLAYBOOK_INVOLVEMENT_GROUP in
 * core/playbook.ts) for filtering and the Google Doc layout.
 */
export type PlaybookInvolvement =
  | 'presides'
  | 'lead'
  | 'executes'
  | 'participates'
  | 'coordinates'
  | 'support'
  | 'logistics'
  | 'tbd';

/** Oversight / execution / support / administrative logistics. */
export type PlaybookRoleGroup = 'oversight' | 'execution' | 'support' | 'logistics' | 'unassigned';

/**
 * Where an entry stands: `agreed` (confirmed by the presidency), `source`
 * (carried over from the source playbook, not yet re-confirmed), or
 * `review` (open question - see its notes).
 */
export type PlaybookStatus = 'agreed' | 'source' | 'review';

export type PlaybookLeaderGroup = 'presidency' | 'office' | 'high_council' | 'organization';

export interface PlaybookLeader {
  /** Stable key referenced by assignments, e.g. `pres`, `c1`, `hc-lee`. */
  id: string;
  /** The calling this seat is, from the calling vocabulary. */
  calling: string;
  /** Current holder's display name (surname is fine). Empty = vacant. */
  name: string;
  /** Short role label for compact display, e.g. "President", "1st", "ES". */
  label?: string;
  group: PlaybookLeaderGroup;
  /** High councilors: the unit they attend. Unit number or a free label. */
  homeUnit?: string;
}

export interface PlaybookAssignment {
  leaderId: string;
  involvement: PlaybookInvolvement;
  /** Per-assignment detail, e.g. "schedules and coordinates follow-up". */
  note?: string;
}

export interface PlaybookResponsibility {
  /** Stable key, e.g. `prospective-elders`. */
  id: string;
  /** Grouping heading, e.g. "Councils", "Portfolio", "Interviews". */
  category: string;
  title: string;
  assignments: PlaybookAssignment[];
  status: PlaybookStatus;
  /** Coordination notes. Notes on `review` entries stay internal. */
  notes?: string;
  /** General Handbook section, e.g. "29.3.8". */
  handbook?: string;
}

/** Which presidency member and high councilor are assigned to a unit. */
export interface PlaybookUnit {
  /**
   * Church unit number when it's a ward or branch in the unit vocabulary;
   * otherwise a free label (e.g. a language group that isn't a unit).
   */
  unit: string;
  presidencyLeaderId?: string;
  highCouncilorId?: string;
  status: PlaybookStatus;
  notes?: string;
}

export interface Playbook {
  /** When the data was last revised, YYYY-MM-DD. */
  updatedAt: string;
  leaders: PlaybookLeader[];
  responsibilities: PlaybookResponsibility[];
  units: PlaybookUnit[];
}
