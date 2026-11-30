import {
  PLAYBOOK_ROLE_GROUP_LABELS,
  PLAYBOOK_STATUS_LABELS,
  assignmentsByGroup,
  categoriesInOrder,
  highCouncilRows,
  leaderName,
  leadersById,
  needsReview,
  playbookUnitLabel,
} from './playbook';
import type { Playbook, PlaybookLeader, PlaybookResponsibility } from '../models/playbook';

/**
 * The playbook rendered as a self-contained document, for pasting into the
 * Google Doc linked from the stake leadership site (or for handing to an
 * assistant to update that Doc).
 *
 * Two audiences:
 *  - `published`: what other stake and unit leaders read. Status flags are
 *    dropped, and so are notes on entries still under review - those are
 *    the presidency's open questions, not guidance.
 *  - `internal`: everything, including status and review notes.
 *
 * The HTML uses plain tables and headings with inline borders only, which
 * is what survives a paste into Google Docs.
 */

export type PlaybookAudience = 'published' | 'internal';

export interface PlaybookExportOptions {
  audience: PlaybookAudience;
  title?: string;
}

const DEFAULT_TITLE = 'Stake Leadership Playbook';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function notesFor(r: { notes?: string; status: string }, audience: PlaybookAudience): string {
  if (!r.notes) return '';
  if (audience === 'published' && r.status === 'review') return '';
  return r.notes;
}

/** "Oversight: Harlow, Okafor; Logistics: Marsh (schedules)". */
export function whoLine(r: PlaybookResponsibility, byId: Map<string, PlaybookLeader>): string {
  return assignmentsByGroup(r, byId)
    .map(
      (g) =>
        `${PLAYBOOK_ROLE_GROUP_LABELS[g.group]}: ` +
        g.entries
          .map(({ leader, assignment }) => {
            const who = leader ? `${leaderName(leader)} (${leader.label ?? leader.calling})` : assignment.leaderId;
            return assignment.note ? `${who} – ${assignment.note}` : who;
          })
          .join(', '),
    )
    .join('; ');
}

const TABLE = 'border-collapse:collapse;width:100%';
const CELL = 'border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left';

function table(headers: string[], rows: string[][]): string {
  const head = headers.map((h) => `<th style="${CELL}">${esc(h)}</th>`).join('');
  const body = rows
    .map((r) => `<tr>${r.map((c) => `<td style="${CELL}">${esc(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<table style="${TABLE}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

interface Section {
  heading: string;
  headers: string[];
  rows: string[][];
}

function sections(p: Playbook, audience: PlaybookAudience): Section[] {
  const byId = leadersById(p);
  const internal = audience === 'internal';
  const out: Section[] = [];

  for (const category of categoriesInOrder(p.responsibilities)) {
    const items = p.responsibilities.filter((r) => r.category === category);
    out.push({
      heading: category,
      headers: ['Responsibility', 'Who', 'Notes', 'Handbook', ...(internal ? ['Status'] : [])],
      rows: items.map((r) => [
        r.title,
        whoLine(r, byId),
        notesFor(r, audience),
        r.handbook ?? '',
        ...(internal ? [needsReview(r) ? PLAYBOOK_STATUS_LABELS.review : PLAYBOOK_STATUS_LABELS[r.status]] : []),
      ]),
    });
  }

  const hc = highCouncilRows(p);
  if (hc.length > 0) {
    out.push({
      heading: 'High Council Assignments',
      headers: ['High councilor', 'Home unit', 'Assigned unit', 'Primary portfolio', 'Additional portfolios', 'Reports to'],
      rows: hc.map((row) => [
        leaderName(row.leader),
        playbookUnitLabel(row.leader.homeUnit),
        row.units.map((u) => playbookUnitLabel(u.unit)).join(', ') || 'TBD',
        row.primary.map((r) => r.title).join(', ') || 'TBD',
        row.additional.map((r) => r.title).join(', '),
        row.reportsTo.map(leaderName).join(', '),
      ]),
    });
  }

  if (p.units.length > 0) {
    out.push({
      heading: 'Unit Assignments',
      headers: ['Unit', 'Stake presidency', 'High councilor', 'Notes'],
      rows: p.units.map((u) => [
        playbookUnitLabel(u.unit),
        u.presidencyLeaderId ? leaderName(byId.get(u.presidencyLeaderId)) : 'TBD',
        u.highCouncilorId ? leaderName(byId.get(u.highCouncilorId)) : 'TBD',
        notesFor(u, audience),
      ]),
    });
  }
  return out;
}

export function playbookToHtml(p: Playbook, opts: PlaybookExportOptions): string {
  const title = opts.title ?? DEFAULT_TITLE;
  const parts = [`<h1>${esc(title)}</h1>`, `<p><em>Updated ${esc(p.updatedAt)}</em></p>`];
  for (const s of sections(p, opts.audience)) {
    parts.push(`<h2>${esc(s.heading)}</h2>`, table(s.headers, s.rows));
  }
  return parts.join('\n');
}

/** Plain-text fallback for the clipboard: one tab-separated table per section. */
export function playbookToText(p: Playbook, opts: PlaybookExportOptions): string {
  const title = opts.title ?? DEFAULT_TITLE;
  const parts = [title, `Updated ${p.updatedAt}`];
  for (const s of sections(p, opts.audience)) {
    parts.push('', s.heading, s.headers.join('\t'), ...s.rows.map((r) => r.join('\t')));
  }
  return parts.join('\n');
}
