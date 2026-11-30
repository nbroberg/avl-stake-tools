import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { PlaybookService } from '../core/playbook.service';
import {
  PLAYBOOK_INVOLVEMENT_LABELS,
  PLAYBOOK_LEADER_GROUP_LABELS,
  PLAYBOOK_LEADER_GROUP_ORDER,
  PLAYBOOK_ROLE_GROUP_LABELS,
  assignmentsByGroup,
  categoriesInOrder,
  highCouncilRows,
  isShared,
  leaderName,
  leaderTitle,
  leadersById,
  matchesSearch,
  needsReview,
  playbookUnitLabel,
  responsibilitiesForLeader,
  unitNeedsReview,
  unitsForLeader,
  validatePlaybook,
} from '../core/playbook';
import { playbookToHtml, playbookToText, type PlaybookAudience } from '../core/playbook-export';
import type { PlaybookLeader, PlaybookResponsibility } from '../models/playbook';

type PlaybookView = 'responsibility' | 'leader' | 'unit' | 'hc';

const VIEW_LABELS: Record<PlaybookView, string> = {
  responsibility: 'Responsibilities',
  leader: 'By leader',
  unit: 'Units',
  hc: 'High council',
};

/**
 * Quick reference for the stake presidency and high council: who owns
 * what. Read-only - the playbook is maintained outside the app (see
 * core/playbook.service.ts and docs/playbook-data.md). Everyone else in
 * the stake gets the same content as a Google Doc, via "Copy for Google
 * Doc" below.
 */
@Component({
  selector: 'app-playbook',
  standalone: true,
  imports: [FormsModule],
  styles: `
    .tabs { display: flex; gap: 0.35rem; flex-wrap: wrap; }
    .tabs button { min-height: 2.25rem; padding: 0.35rem 0.8rem; font-size: 0.9rem; }
    .tabs button[aria-pressed='true'] {
      background: var(--primary); color: white; border-color: var(--primary);
    }
    .resp + .resp { border-top: 1px solid var(--divider); padding-top: 0.6rem; margin-top: 0.6rem; }
    .who { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 0.6rem; margin-top: 0.3rem; }
    .who dt { color: var(--muted); font-size: 0.8rem; font-weight: 600; padding-top: 0.1rem; }
    .who dd { margin: 0; font-size: 0.9rem; }
    .tag { font-size: 0.7rem; padding: 0.1rem 0.5rem; vertical-align: middle; margin-left: 0.3rem; }
    .tag-review { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); }
    .tag-shared { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); }
    .tag-agreed { background: color-mix(in srgb, var(--link) 15%, transparent); color: var(--link); }
    h2 { font-size: 1.05rem; margin: 0 0 0.5rem; }
    h3 { font-size: 0.95rem; margin: 0.25rem 0; }
    .kv { display: grid; grid-template-columns: max-content 1fr; gap: 0.2rem 0.75rem; margin: 0.35rem 0 0; }
    .kv dt { color: var(--muted); font-size: 0.85rem; }
    .kv dd { margin: 0; }
    ul.plain { margin: 0.25rem 0 0; padding-left: 1.1rem; }
    ul.plain li { margin: 0.15rem 0; }
    .status { min-height: 1.2rem; }
    @media print {
      .controls { display: none !important; }
      .card { border: none; padding: 0; break-inside: avoid; }
    }
  `,
  template: `
    <div class="stack">
      <div>
        <h1 style="margin: 0 0 0.25rem">Playbook</h1>
        <p class="muted text-sm" style="margin: 0">
          Who owns what across the stake presidency, high council and stake organizations.
          @if (playbook(); as p) {
            Updated {{ p.updatedAt }}.
          }
        </p>
      </div>

      @if (playbook() === undefined) {
        <p class="muted">Loading…</p>
      } @else if (playbook() === null) {
        <div class="card">
          <strong>Playbook data isn't connected yet.</strong>
          <p class="muted text-sm" style="margin: 0.35rem 0 0">
            This page is being trialled with sample data in demo mode while we decide where the
            real playbook lives.
          </p>
        </div>
      } @else {
        @if (problems().length > 0) {
          <div class="card text-sm">
            <strong class="text-danger">The playbook data has {{ problems().length }} problem(s):</strong>
            <ul class="plain">
              @for (msg of problems(); track msg) {
                <li>{{ msg }}</li>
              }
            </ul>
          </div>
        }

        <div class="stack controls">
          <div class="tabs" role="group" aria-label="View">
            @for (v of views; track v) {
              <button class="btn" type="button" [attr.aria-pressed]="view() === v" (click)="view.set(v)">
                {{ viewLabels[v] }}
              </button>
            }
          </div>

          @if (view() === 'responsibility') {
            <div class="row" style="align-items: end">
              <div class="field" style="flex: 1 1 14rem">
                <label for="pb-search">Search</label>
                <input
                  id="pb-search"
                  type="search"
                  placeholder="e.g. seminary, temple, Okafor"
                  [ngModel]="search()"
                  (ngModelChange)="search.set($event)"
                />
              </div>
              <div class="field" style="flex: 1 1 10rem">
                <label for="pb-category">Category</label>
                <select id="pb-category" [ngModel]="category()" (ngModelChange)="category.set($event)">
                  <option value="">All</option>
                  @for (c of categories(); track c) {
                    <option [value]="c">{{ c }}</option>
                  }
                </select>
              </div>
            </div>
            <label class="row text-sm muted" style="gap: 0.5rem">
              <input type="checkbox" [ngModel]="reviewOnly()" (ngModelChange)="reviewOnly.set($event)" />
              Only items needing review ({{ reviewCount() }})
            </label>
          }

          @if (view() === 'leader') {
            <div class="field">
              <label for="pb-leader">Leader</label>
              <select id="pb-leader" [ngModel]="leaderId()" (ngModelChange)="leaderIdChoice.set($event)">
                @for (g of leaderGroups(); track g.group) {
                  <optgroup [label]="g.label">
                    @for (l of g.leaders; track l.id) {
                      <option [value]="l.id">{{ leaderTitle(l) }}</option>
                    }
                  </optgroup>
                }
              </select>
            </div>
          }

          <div class="row">
            <button class="btn" type="button" (click)="copy('published')">Copy for Google Doc</button>
            <button class="btn" type="button" (click)="copy('internal')">Copy with review notes</button>
            <button class="btn" type="button" (click)="print()">Print</button>
          </div>
          <div class="status text-sm muted" aria-live="polite">{{ copyStatus() }}</div>
        </div>

        <!-- ============ By responsibility ============ -->
        @if (view() === 'responsibility') {
          @if (filteredByCategory().length === 0) {
            <p class="muted">Nothing matches.</p>
          }
          @for (section of filteredByCategory(); track section.category) {
            <section class="card">
              <h2>{{ section.category }}</h2>
              @for (r of section.items; track r.id) {
                <div class="resp">
                  <strong>{{ r.title }}</strong>
                  @if (isShared(r, byId())) {
                    <span class="badge tag tag-shared">Shared</span>
                  }
                  @if (needsReview(r)) {
                    <span class="badge tag tag-review">Needs review</span>
                  } @else if (r.status === 'agreed') {
                    <span class="badge tag tag-agreed">Agreed</span>
                  }
                  @if (r.handbook) {
                    <span class="muted text-sm"> · Handbook {{ r.handbook }}</span>
                  }
                  <dl class="who">
                    @for (g of assignmentsByGroup(r, byId()); track g.group) {
                      <dt>{{ roleGroupLabels[g.group] }}</dt>
                      <dd>
                        @for (e of g.entries; track e.assignment.leaderId; let last = $last) {
                          <span [title]="e.leader?.calling ?? ''">{{ entryText(e.leader, e.assignment.involvement) }}</span>
                          @if (e.assignment.note) {
                            <span class="muted"> – {{ e.assignment.note }}</span>
                          }
                          @if (!last) {
                            <span>, </span>
                          }
                        }
                      </dd>
                    }
                  </dl>
                  @if (r.notes) {
                    <div class="muted text-sm" style="margin-top: 0.25rem">{{ r.notes }}</div>
                  }
                </div>
              }
            </section>
          }
        }

        <!-- ============ By leader ============ -->
        @if (view() === 'leader') {
          @if (selectedLeader(); as l) {
            <section class="card">
              <h2 style="margin-bottom: 0.15rem">{{ leaderName(l) }}</h2>
              <div class="muted text-sm">{{ l.calling }}</div>
              @if (l.homeUnit) {
                <div class="muted text-sm">Home unit: {{ playbookUnitLabel(l.homeUnit) }}</div>
              }

              @if (leaderUnits().length > 0) {
                <h3 style="margin-top: 0.75rem">Assigned units</h3>
                <ul class="plain">
                  @for (u of leaderUnits(); track u.unit) {
                    <li>
                      {{ playbookUnitLabel(u.unit) }}
                      @if (u.presidencyLeaderId !== l.id && u.presidencyLeaderId) {
                        <span class="muted text-sm">
                          · with {{ leaderName(byId().get(u.presidencyLeaderId)) }}</span
                        >
                      }
                      @if (u.highCouncilorId !== l.id && u.highCouncilorId) {
                        <span class="muted text-sm">
                          · with {{ leaderName(byId().get(u.highCouncilorId)) }}</span
                        >
                      }
                    </li>
                  }
                </ul>
              }

              @if (leaderResponsibilities().length === 0) {
                <p class="muted text-sm">No responsibilities assigned.</p>
              }
              @for (g of leaderResponsibilities(); track g.group) {
                <h3 style="margin-top: 0.75rem">{{ roleGroupLabels[g.group] }}</h3>
                <ul class="plain">
                  @for (item of g.items; track item.responsibility.id) {
                    <li>
                      {{ item.responsibility.title }}
                      <span class="muted text-sm">
                        · {{ involvementLabels[item.assignment.involvement] }} ·
                        {{ item.responsibility.category }}</span
                      >
                      @if (coOwners(item.responsibility, l); as others) {
                        <span class="muted text-sm"> · with {{ others }}</span>
                      }
                      @if (item.assignment.note) {
                        <div class="muted text-sm">{{ item.assignment.note }}</div>
                      }
                      @if (needsReview(item.responsibility)) {
                        <span class="badge tag tag-review">Needs review</span>
                      }
                    </li>
                  }
                </ul>
              }
            </section>
          }
        }

        <!-- ============ By unit ============ -->
        @if (view() === 'unit') {
          <div class="stack">
            @for (u of playbook()!.units; track u.unit) {
              <div class="card">
                <strong>{{ playbookUnitLabel(u.unit) }}</strong>
                @if (unitNeedsReview(u)) {
                  <span class="badge tag tag-review">Needs review</span>
                }
                <dl class="kv">
                  <dt>Stake presidency</dt>
                  <dd>{{ u.presidencyLeaderId ? leaderTitle(byId().get(u.presidencyLeaderId)) : 'TBD' }}</dd>
                  <dt>High councilor</dt>
                  <dd>{{ u.highCouncilorId ? leaderName(byId().get(u.highCouncilorId)) : 'TBD' }}</dd>
                </dl>
                @if (u.notes) {
                  <div class="muted text-sm" style="margin-top: 0.3rem">{{ u.notes }}</div>
                }
              </div>
            }
          </div>
        }

        <!-- ============ High council ============ -->
        @if (view() === 'hc') {
          <div class="stack">
            @for (row of hcRows(); track row.leader.id) {
              <div class="card">
                <strong>{{ leaderName(row.leader) }}</strong>
                @if (row.leader.homeUnit) {
                  <span class="muted text-sm"> · attends {{ playbookUnitLabel(row.leader.homeUnit) }}</span>
                }
                <dl class="kv">
                  <dt>Assigned unit</dt>
                  <dd>{{ unitList(row.units) || 'TBD' }}</dd>
                  <dt>Primary portfolio</dt>
                  <dd>{{ titles(row.primary) || 'TBD' }}</dd>
                  @if (row.additional.length > 0) {
                    <dt>Also supports</dt>
                    <dd>{{ titles(row.additional) }}</dd>
                  }
                  @if (row.reportsTo.length > 0) {
                    <dt>Reports to</dt>
                    <dd>{{ names(row.reportsTo) }}</dd>
                  }
                </dl>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class PlaybookComponent {
  private readonly playbookService = inject(PlaybookService);

  protected readonly views: PlaybookView[] = ['responsibility', 'leader', 'unit', 'hc'];
  protected readonly viewLabels = VIEW_LABELS;
  protected readonly roleGroupLabels = PLAYBOOK_ROLE_GROUP_LABELS;
  protected readonly involvementLabels = PLAYBOOK_INVOLVEMENT_LABELS;
  protected readonly assignmentsByGroup = assignmentsByGroup;
  protected readonly isShared = isShared;
  protected readonly needsReview = needsReview;
  protected readonly unitNeedsReview = unitNeedsReview;
  protected readonly leaderName = leaderName;
  protected readonly leaderTitle = leaderTitle;
  protected readonly playbookUnitLabel = playbookUnitLabel;

  /** undefined = loading, null = not connected. */
  protected readonly playbook = toSignal(this.playbookService.playbook());

  protected readonly view = signal<PlaybookView>('responsibility');
  protected readonly search = signal('');
  protected readonly category = signal('');
  protected readonly reviewOnly = signal(false);
  protected readonly leaderIdChoice = signal<string | null>(null);
  protected readonly copyStatus = signal('');

  protected readonly byId = computed(() => {
    const p = this.playbook();
    return p ? leadersById(p) : new Map<string, PlaybookLeader>();
  });

  protected readonly problems = computed(() => {
    const p = this.playbook();
    return p ? validatePlaybook(p) : [];
  });

  protected readonly categories = computed(() => categoriesInOrder(this.playbook()?.responsibilities ?? []));

  protected readonly reviewCount = computed(
    () => (this.playbook()?.responsibilities ?? []).filter(needsReview).length,
  );

  protected readonly filteredByCategory = computed(() => {
    const p = this.playbook();
    if (!p) return [];
    const byId = this.byId();
    const items = p.responsibilities.filter(
      (r) =>
        (!this.category() || r.category === this.category()) &&
        (!this.reviewOnly() || needsReview(r)) &&
        matchesSearch(r, this.search(), byId),
    );
    return categoriesInOrder(items).map((category) => ({
      category,
      items: items.filter((r) => r.category === category),
    }));
  });

  protected readonly leaderGroups = computed(() => {
    const leaders = this.playbook()?.leaders ?? [];
    return PLAYBOOK_LEADER_GROUP_ORDER.map((group) => ({
      group,
      label: PLAYBOOK_LEADER_GROUP_LABELS[group],
      leaders: leaders.filter((l) => l.group === group),
    })).filter((g) => g.leaders.length > 0);
  });

  /** The chosen leader, defaulting to the first one listed. */
  protected readonly leaderId = computed(() => this.leaderIdChoice() ?? this.playbook()?.leaders[0]?.id ?? '');

  protected readonly selectedLeader = computed(() => this.byId().get(this.leaderId()));

  protected readonly leaderResponsibilities = computed(() => {
    const p = this.playbook();
    return p ? responsibilitiesForLeader(p, this.leaderId()) : [];
  });

  protected readonly leaderUnits = computed(() => {
    const p = this.playbook();
    return p ? unitsForLeader(p, this.leaderId()) : [];
  });

  protected readonly hcRows = computed(() => {
    const p = this.playbook();
    return p ? highCouncilRows(p) : [];
  });

  protected entryText(leader: PlaybookLeader | undefined, involvement: keyof typeof PLAYBOOK_INVOLVEMENT_LABELS): string {
    const name = leader ? `${leaderName(leader)} (${leader.label ?? leader.calling})` : 'Unknown';
    // The role group already says Oversight/Execution/...; only add the
    // involvement word where it says something the group doesn't.
    return involvement === 'presides' || involvement === 'participates' || involvement === 'coordinates'
      ? `${name}, ${PLAYBOOK_INVOLVEMENT_LABELS[involvement].toLowerCase()}`
      : name;
  }

  /** Other leaders on the same responsibility, for "with …" context. */
  protected coOwners(r: PlaybookResponsibility, self: PlaybookLeader): string {
    const byId = this.byId();
    return r.assignments
      .filter((a) => a.leaderId !== self.id)
      .map((a) => leaderName(byId.get(a.leaderId)))
      .join(', ');
  }

  protected titles(rs: PlaybookResponsibility[]): string {
    return rs.map((r) => r.title).join(', ');
  }

  protected names(ls: PlaybookLeader[]): string {
    return ls.map(leaderName).join(', ');
  }

  protected unitList(us: { unit: string }[]): string {
    return us.map((u) => playbookUnitLabel(u.unit)).join(', ');
  }

  protected print(): void {
    window.print();
  }

  /**
   * Puts the whole playbook on the clipboard as formatted HTML (tables
   * and headings paste cleanly into Google Docs) with a plain-text
   * fallback for anywhere that doesn't take rich text.
   */
  protected async copy(audience: PlaybookAudience): Promise<void> {
    const p = this.playbook();
    if (!p) return;
    const html = playbookToHtml(p, { audience });
    const text = playbookToText(p, { audience });
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([text], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      this.copyStatus.set(
        audience === 'published'
          ? 'Copied. Paste into the Google Doc - review notes were left out.'
          : 'Copied, including status and review notes.',
      );
    } catch {
      this.copyStatus.set("Couldn't reach the clipboard from this browser.");
    }
  }
}
