import type {
  Playbook,
  PlaybookAssignment,
  PlaybookInvolvement,
  PlaybookLeader,
  PlaybookResponsibility,
  PlaybookStatus,
  PlaybookUnit,
} from '../../models/playbook';

/**
 * Invented playbook for demo mode. Every name is made up and every unit is
 * one of the demo units (core/demo/demo-units.ts), but the SHAPE mirrors
 * the real stake playbook - presidency portfolios, shared items, councils,
 * interviews, high council portfolios and unit pairings, open review
 * questions, a vacant seat and a group that isn't a Church unit - so the
 * page can be judged against realistic data without showing any.
 */

const leaders: PlaybookLeader[] = [
  { id: 'pres', calling: 'Stake President', name: 'Harlow', label: 'President', group: 'presidency' },
  { id: 'c1', calling: 'Stake Presidency First Counselor', name: 'Okafor', label: '1st Counselor', group: 'presidency' },
  { id: 'c2', calling: 'Stake Presidency Second Counselor', name: 'Lindqvist', label: '2nd Counselor', group: 'presidency' },
  { id: 'es', calling: 'Stake Executive Secretary', name: 'Marsh', label: 'Exec. Secretary', group: 'office' },
  { id: 'clerk', calling: 'Stake Clerk', name: 'Ibarra', label: 'Clerk', group: 'office' },

  { id: 'hc-abbott', calling: 'Stake High Councilor', name: 'Abbott', label: 'High Councilor', group: 'high_council', homeUnit: '900104' },
  { id: 'hc-brennan', calling: 'Stake High Councilor', name: 'Brennan', label: 'High Councilor', group: 'high_council', homeUnit: '900107' },
  { id: 'hc-castillo', calling: 'Stake High Councilor', name: 'Castillo', label: 'High Councilor', group: 'high_council', homeUnit: '900104' },
  { id: 'hc-delacroix', calling: 'Stake High Councilor', name: 'Delacroix', label: 'High Councilor', group: 'high_council', homeUnit: '900103' },
  { id: 'hc-ellery', calling: 'Stake High Councilor', name: 'Ellery', label: 'High Councilor', group: 'high_council', homeUnit: '900101' },
  { id: 'hc-fontaine', calling: 'Stake High Councilor', name: 'Fontaine', label: 'High Councilor', group: 'high_council', homeUnit: '900101' },
  { id: 'hc-garrity', calling: 'Stake High Councilor', name: 'Garrity', label: 'High Councilor', group: 'high_council', homeUnit: '900106' },
  { id: 'hc-hollis', calling: 'Stake High Councilor', name: 'Hollis', label: 'High Councilor', group: 'high_council', homeUnit: '900109' },
  { id: 'hc-iverson', calling: 'Stake High Councilor', name: 'Iverson', label: 'High Councilor', group: 'high_council', homeUnit: '900102' },
  { id: 'hc-jansen', calling: 'Stake High Councilor', name: 'Jansen', label: 'High Councilor', group: 'high_council', homeUnit: '900105' },
  { id: 'hc-kowalski', calling: 'Stake High Councilor', name: 'Kowalski', label: 'High Councilor', group: 'high_council', homeUnit: '900102' },
  { id: 'hc-seat12', calling: 'Stake High Councilor', name: '', label: 'High Councilor', group: 'high_council' },

  { id: 'rs', calling: 'Stake Relief Society President', name: 'Pratt', label: 'Stake RS President', group: 'organization' },
  { id: 'ym', calling: 'Stake Young Men President', name: 'Quinn', label: 'Stake YM President', group: 'organization' },
  { id: 'yw', calling: 'Stake Young Women President', name: 'Reyes', label: 'Stake YW President', group: 'organization' },
  { id: 'pri', calling: 'Stake Primary President', name: 'Sato', label: 'Stake Primary President', group: 'organization' },
  { id: 'ss', calling: 'Stake Sunday School President', name: 'Tran', label: 'Stake SS President', group: 'organization' },
  { id: 'ep', calling: 'Stake Emergency Preparedness Director', name: 'Vance', label: 'Emergency Prep. Director', group: 'organization' },
];

/** "pres:lead c1:lead es:logistics" -> assignments. Demo-only shorthand. */
function as(spec: string, notes: Record<string, string> = {}): PlaybookAssignment[] {
  return spec
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((pair) => {
      const [leaderId, involvement] = pair.split(':');
      return { leaderId, involvement: involvement as PlaybookInvolvement, ...(notes[leaderId] ? { note: notes[leaderId] } : {}) };
    });
}

function r(
  category: string,
  title: string,
  spec: string,
  status: PlaybookStatus = 'source',
  extra: { notes?: string; handbook?: string; who?: Record<string, string> } = {},
): PlaybookResponsibility {
  const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    id,
    category,
    title,
    assignments: as(spec, extra.who),
    status,
    ...(extra.notes ? { notes: extra.notes } : {}),
    ...(extra.handbook ? { handbook: extra.handbook } : {}),
  };
}

const W = 'Work of salvation';
const C = 'Councils';
const P = 'Portfolio';
const I = 'Interviews';
const A = 'Administration';

const responsibilities: PlaybookResponsibility[] = [
  r(W, 'Living the gospel', 'pres:lead c1:lead c2:lead', 'source', { handbook: '1.2' }),
  r(W, 'Caring for those in need', 'c1:lead', 'source', { handbook: '1.2' }),
  r(W, 'Inviting all to receive the gospel', 'pres:lead', 'source', { handbook: '1.2' }),
  r(W, 'Uniting families for eternity', 'c2:lead', 'source', { handbook: '1.2' }),

  r(C, 'Stake council', 'pres:presides c1:participates c2:participates es:coordinates', 'source', {
    notes: 'Executive secretary facilitates logistics.',
  }),
  r(C, 'Adult leadership committee', 'pres:presides c1:participates c2:participates', 'source', { handbook: '29.3.8' }),
  r(C, 'Youth leadership committee', 'c1:tbd c2:tbd', 'review', {
    notes: 'Both counselors marked presiding in the draft; confirm chair.',
    handbook: '29.3.9',
  }),
  r(C, 'Stake bishops’ council', 'pres:presides', 'source', { handbook: '29.3.10' }),
  r(C, 'Membership councils', 'pres:presides', 'source'),
  r(C, 'Young single adult committee', 'c1:presides', 'source'),
  r(C, 'Stake activities committee', 'c2:lead', 'review', { notes: 'Confirm high council activities support.' }),

  r(P, 'Missionary work', 'pres:lead hc-iverson:executes'),
  r(P, 'Bishops', 'pres:lead'),
  r(P, 'Relief Society', 'pres:lead rs:executes', 'agreed'),
  r(P, 'Sunday School', 'pres:lead hc-abbott:executes ss:executes'),
  r(P, 'Young Men', 'c1:lead c2:lead hc-jansen:executes ym:executes', 'review', {
    notes: 'Confirm division between counselors.',
  }),
  r(P, 'Young Women', 'c1:lead c2:lead yw:executes', 'review', { notes: 'Confirm division and high council support.' }),
  r(P, 'Primary', 'c2:lead pri:executes', 'review', { notes: 'Confirm high council support.' }),
  r(P, 'Seminary', 'c1:lead c2:lead hc-seat12:executes hc-delacroix:support', 'review', {
    notes: 'Confirm counselor and high council division.',
  }),
  r(P, 'Elders quorum presidencies', 'c1:lead'),
  r(P, 'Church history', 'c1:lead hc-brennan:support clerk:support', 'source', { notes: 'Clerk supports unit histories.' }),
  r(P, 'Temple and family history', 'c1:lead c2:lead hc-kowalski:executes hc-brennan:support', 'review', {
    notes: 'Confirm division between counselors.',
  }),
  r(P, 'Ministering', 'c1:lead c2:lead', 'review', { notes: 'Coordinate elders quorum and Relief Society efforts.' }),
  r(P, 'Finance and audits', 'c1:lead hc-brennan:support hc-delacroix:support clerk:support', 'review', {
    notes: 'Confirm high council division.',
  }),
  r(P, 'Welfare and self-reliance', 'c1:lead hc-castillo:executes rs:support'),
  r(P, 'Institute', 'c1:lead c2:lead hc-ellery:executes', 'review', { notes: 'Confirm division.' }),
  r(P, 'Young single adults', 'c2:lead hc-ellery:support', 'review', {
    notes: 'Committee chaired by the first counselor; portfolio reports to the second. Confirm distinction.',
  }),
  r(P, 'Music', 'c2:lead hc-delacroix:support'),
  r(P, 'Physical facilities', 'c2:lead hc-kowalski:support hc-garrity:executes'),
  r(P, 'Technology', 'c2:lead hc-hollis:executes clerk:support', 'review', {
    notes: 'Clerk supports technology; confirm transition.',
  }),
  r(P, 'Emergency preparedness and unit security', 'c2:lead hc-hollis:support ep:executes'),
  r(P, 'Spanish-speaking groups', 'pres:lead hc-fontaine:executes', 'agreed'),
  r(
    P,
    'Prospective elders',
    'pres:executes c1:executes c2:executes es:logistics clerk:logistics',
    'agreed',
    {
      notes: 'All three presidency members execute with bishops and elders quorum presidencies in their assigned units.',
      who: { es: 'schedules and coordinates follow-up', clerk: 'tracks progress' },
    },
  ),

  r(I, 'Initial temple recommends', 'pres:lead es:logistics'),
  r(I, 'Temple recommend renewals', 'c1:lead c2:lead es:logistics clerk:support', 'source', {
    notes: 'Counselors assigned; president retains authority as applicable.',
  }),
  r(I, 'Elder or high priest ordination interviews', 'c1:lead c2:lead es:logistics clerk:support'),
  r(I, 'Church university endorsements', 'c1:lead c2:lead es:logistics'),
  r(I, 'Recommend and release full-time missionaries', 'pres:lead es:logistics'),
  r(I, 'Specified stake and unit leadership callings', 'pres:lead es:logistics clerk:support'),

  r(A, 'Meeting agendas', 'es:lead', 'source', { handbook: '6.4.1' }),
  r(A, 'Action-item follow-up', 'es:lead'),
];

const units: PlaybookUnit[] = [
  { unit: '900101', presidencyLeaderId: 'c1', highCouncilorId: 'hc-kowalski', status: 'source' },
  { unit: '900102', presidencyLeaderId: 'c1', highCouncilorId: 'hc-garrity', status: 'source' },
  { unit: '900103', presidencyLeaderId: 'c1', highCouncilorId: 'hc-hollis', status: 'source' },
  { unit: '900104', presidencyLeaderId: 'c1', status: 'review', notes: 'Confirm high council assignment.' },
  { unit: '900105', presidencyLeaderId: 'c1', highCouncilorId: 'hc-ellery', status: 'source' },
  { unit: '900106', presidencyLeaderId: 'pres', highCouncilorId: 'hc-abbott', status: 'source' },
  { unit: '900107', presidencyLeaderId: 'pres', highCouncilorId: 'hc-iverson', status: 'source' },
  { unit: 'Spanish-speaking groups', presidencyLeaderId: 'pres', highCouncilorId: 'hc-fontaine', status: 'agreed' },
  { unit: '900108', presidencyLeaderId: 'c2', highCouncilorId: 'hc-jansen', status: 'source' },
  { unit: '900109', presidencyLeaderId: 'c2', status: 'review', notes: 'Confirm high council assignment.' },
  { unit: '900110', presidencyLeaderId: 'c2', highCouncilorId: 'hc-castillo', status: 'review', notes: 'Tentative.' },
  { unit: '900111', presidencyLeaderId: 'c2', highCouncilorId: 'hc-brennan', status: 'source' },
];

export const DEMO_PLAYBOOK: Playbook = {
  updatedAt: '2026-11-30',
  leaders,
  responsibilities,
  units,
};
