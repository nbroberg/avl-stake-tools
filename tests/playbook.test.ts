import { describe, expect, it } from 'vitest';
import {
  categoriesInOrder,
  highCouncilRows,
  isShared,
  leaderName,
  leadersById,
  matchesSearch,
  needsReview,
  responsibilitiesForLeader,
  unitsForLeader,
  validatePlaybook,
} from '../src/app/core/playbook';
import { playbookToHtml, playbookToText, whoLine } from '../src/app/core/playbook-export';
import { DEMO_PLAYBOOK } from '../src/app/core/demo/demo-playbook';
import type { Playbook } from '../src/app/models/playbook';

const p = DEMO_PLAYBOOK;
const byId = leadersById(p);
const find = (id: string) => p.responsibilities.find((r) => r.id === id)!;

describe('demo playbook', () => {
  it('is structurally valid', () => {
    expect(validatePlaybook(p)).toEqual([]);
  });
});

describe('validatePlaybook', () => {
  it('flags dangling leader ids and duplicate keys', () => {
    const bad: Playbook = {
      updatedAt: '2026-01-01',
      leaders: [
        { id: 'a', calling: 'Stake President', name: 'A', group: 'presidency' },
        { id: 'a', calling: 'Stake Clerk', name: 'B', group: 'office' },
      ],
      responsibilities: [
        { id: 'x', category: 'C', title: 'X', status: 'source', assignments: [{ leaderId: 'nope', involvement: 'lead' }] },
        { id: 'x', category: 'C', title: ' ', status: 'source', assignments: [] },
      ],
      units: [{ unit: 'Somewhere', highCouncilorId: 'ghost', status: 'source' }],
    };
    const problems = validatePlaybook(bad);
    expect(problems).toContain('Duplicate leader id "a".');
    expect(problems).toContain('Duplicate responsibility id "x".');
    expect(problems).toContain('"X" names unknown leader "nope".');
    expect(problems).toContain('Responsibility "x" has no title.');
    expect(problems).toContain('Unit "Somewhere" names unknown leader "ghost".');
  });
});

describe('shared and review flags', () => {
  it('derives "Shared" from two or more presidency owners', () => {
    expect(isShared(find('prospective-elders'), byId)).toBe(true);
    expect(isShared(find('young-men'), byId)).toBe(true);
    expect(isShared(find('missionary-work'), byId)).toBe(false);
  });

  it('does not count a high councilor or office toward "Shared"', () => {
    // Welfare: 1st counselor leads, a high councilor executes.
    expect(isShared(find('welfare-and-self-reliance'), byId)).toBe(false);
  });

  it('flags review status and TBD roles', () => {
    expect(needsReview(find('youth-leadership-committee'))).toBe(true);
    expect(needsReview(find('ministering'))).toBe(true);
    expect(needsReview(find('missionary-work'))).toBe(false);
  });
});

describe('lookups', () => {
  it('keeps categories in first-appearance order', () => {
    expect(categoriesInOrder(p.responsibilities)).toEqual([
      'Work of salvation',
      'Councils',
      'Portfolio',
      'Interviews',
      'Administration',
    ]);
  });

  it('groups a leader’s responsibilities by role group', () => {
    const es = responsibilitiesForLeader(p, 'es');
    expect(es.map((g) => g.group)).toEqual(['oversight', 'logistics']);
    const logistics = es.find((g) => g.group === 'logistics')!;
    expect(logistics.items.map((i) => i.responsibility.id)).toContain('prospective-elders');
  });

  it('finds units for presidency members and high councilors', () => {
    expect(unitsForLeader(p, 'pres').map((u) => u.unit)).toContain('Spanish-speaking groups');
    expect(unitsForLeader(p, 'hc-fontaine').map((u) => u.unit)).toEqual(['Spanish-speaking groups']);
  });

  it('builds high council rows with primary portfolio and who it reports to', () => {
    const rows = highCouncilRows(p);
    expect(rows).toHaveLength(12);
    const castillo = rows.find((r) => r.leader.id === 'hc-castillo')!;
    expect(castillo.primary.map((r) => r.title)).toEqual(['Welfare and self-reliance']);
    expect(castillo.reportsTo.map(leaderName)).toEqual(['Okafor']);
    const brennan = rows.find((r) => r.leader.id === 'hc-brennan')!;
    expect(brennan.primary).toEqual([]);
    expect(brennan.additional.map((r) => r.title)).toEqual([
      'Church history',
      'Temple and family history',
      'Finance and audits',
    ]);
  });

  it('shows a vacant seat as Vacant', () => {
    expect(leaderName(byId.get('hc-seat12'))).toBe('Vacant');
  });

  it('searches titles, notes and leader names, all terms required', () => {
    const r = find('prospective-elders');
    expect(matchesSearch(r, 'prospective', byId)).toBe(true);
    expect(matchesSearch(r, 'marsh follow-up', byId)).toBe(true);
    expect(matchesSearch(r, 'marsh seminary', byId)).toBe(false);
    expect(matchesSearch(r, '', byId)).toBe(true);
  });
});

describe('export', () => {
  it('describes who does what by role group', () => {
    expect(whoLine(find('prospective-elders'), byId)).toBe(
      'Execution: Harlow (President), Okafor (1st Counselor), Lindqvist (2nd Counselor); ' +
        'Logistics: Marsh (Exec. Secretary) – schedules and coordinates follow-up, Ibarra (Clerk) – tracks progress',
    );
  });

  it('leaves review notes and status out of the published version', () => {
    const published = playbookToHtml(p, { audience: 'published' });
    expect(published).not.toContain('Confirm division between counselors.');
    expect(published).not.toContain('Needs review');
    // Notes on settled items stay.
    expect(published).toContain('Executive secretary facilitates logistics.');

    const internal = playbookToHtml(p, { audience: 'internal' });
    expect(internal).toContain('Confirm division between counselors.');
    expect(internal).toContain('Needs review');
  });

  it('escapes HTML in the data', () => {
    const tricky: Playbook = {
      ...p,
      responsibilities: [{ id: 't', category: 'C', title: '<b>x</b> & y', status: 'agreed', assignments: [] }],
    };
    expect(playbookToHtml(tricky, { audience: 'published' })).toContain('&lt;b&gt;x&lt;/b&gt; &amp; y');
  });

  it('produces a tab-separated plain-text fallback', () => {
    const text = playbookToText(p, { audience: 'published' });
    expect(text).toContain('High Council Assignments');
    expect(text).toContain('Responsibility\tWho\tNotes\tHandbook');
  });
});
