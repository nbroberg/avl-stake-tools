import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  HC_NOTICE_DAYS,
  addDays,
  advancementAwaitsAnnouncement,
  callingAwaitsAnnouncement,
  formatAnnounceOn,
  latestUndoableBatch,
  stakeToday,
  sundayChoices,
} from '../core/announcement';
import { AnnouncementConflictError, AnnouncementsService } from '../core/announcements.service';
import { AuthService } from '../core/auth.service';
import { CallingsService } from '../core/callings.service';
import { formatTimestamp } from '../core/calling-status';
import { PriesthoodAdvancementsService } from '../core/priesthood-advancements.service';
import { canApproveAnnouncements } from '../core/roles';
import { stakeUnits, workflowScopeLabel } from '../core/units';
import {
  ADVANCEMENT_TYPE_LABELS,
  type CallingWorkflow,
  type PriesthoodAdvancementWorkflow,
} from '../models/types';

type RowType = 'calling' | 'release' | 'advancement';

interface Row {
  id: string;
  type: RowType;
  link: unknown[];
  personName: string;
  what: string;
  /** When it reached its waiting point (accepted / released / HC approved). */
  since: string;
  announceOn?: string;
}

interface UnitGroup {
  key: string;
  label: string;
  rows: Row[];
}

const TYPE_LABELS: Record<RowType, string> = {
  calling: 'Calling',
  release: 'Release',
  advancement: 'Advancement',
};

/** Empty (not a dash) when the date was never recorded. */
function sinceDate(ts: Parameters<typeof formatTimestamp>[0]): string {
  return ts ? formatTimestamp(ts) : '';
}

function callingRow(w: CallingWorkflow): Row {
  return {
    id: w.id,
    type: w.workflowType,
    link: ['/callings', w.id],
    personName: w.personName,
    what: w.callingName,
    since: sinceDate(w.workflowType === 'release' ? w.extendedDate : w.acceptedDate),
    announceOn: w.announceOn,
  };
}

function advancementRow(w: PriesthoodAdvancementWorkflow): Row {
  return {
    id: w.id,
    type: 'advancement',
    link: ['/advancements', w.id],
    personName: w.personName,
    what: ADVANCEMENT_TYPE_LABELS[w.advancementType],
    since: sinceDate(w.highCouncilApprovedDate),
    announceOn: w.announceOn,
  };
}

/** Stake-level items first, then each unit in the stake's own order. */
function groupByUnit(items: { unit?: string; row: Row }[]): UnitGroup[] {
  const order = ['', ...stakeUnits().map((u) => u.number)];
  const groups = new Map<string, UnitGroup>();
  for (const { unit, row } of items) {
    const key = unit ?? '';
    let group = groups.get(key);
    if (!group) {
      group = { key, label: workflowScopeLabel(unit), rows: [] };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  const rank = (key: string) => {
    const i = order.indexOf(key);
    return i === -1 ? order.length : i;
  };
  return [...groups.values()].sort((a, b) => rank(a.key) - rank(b.key));
}

/**
 * Stake Presidency-only: everything waiting to be cleared for announcement
 * - accepted callings, released releases, and priesthood advancements the
 * high council has approved - with one "Approve all" button. There's
 * deliberately no picking and choosing (see core/announcement.ts): to hold
 * one item back, step it back a stage from its own page first.
 *
 * Below that, what's already approved and waiting to be presented, by
 * Sunday, so the presidency can see what the high council has coming.
 */
@Component({
  selector: 'app-announcements',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="stack">
      <h1 style="margin: 0">Announcements</h1>

      @if (!canApprove()) {
        <p class="muted">This page is for the Stake Presidency.</p>
      } @else {
        <p class="muted" style="margin: 0">
          Callings, releases and priesthood advancements waiting for the stake presidency to
          approve them for announcement. Approving clears all of them at once.
        </p>

        @if (undoable(); as batch) {
          <div class="card row-between undo-bar">
            <span class="text-sm">
              Last approval: <strong>{{ batchSize(batch) }}</strong>
              item{{ batchSize(batch) === 1 ? '' : 's' }}
              @if (batch.announceOn) {
                for <strong>{{ formatAnnounceOn(batch.announceOn) }}</strong>
              }
            </span>
            <button type="button" class="btn" [disabled]="busy()" (click)="undo()">Undo</button>
          </div>
        }

        @if (error()) {
          <p class="text-sm error" role="alert" style="margin: 0">{{ error() }}</p>
        }

        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (waitingCount() === 0) {
          <div class="card">
            <p class="muted" style="margin: 0">Nothing is waiting for announcement approval.</p>
          </div>
        } @else {
          <div class="card stack">
            <strong>Waiting for approval ({{ waitingCount() }})</strong>
            @for (group of waitingGroups(); track group.key) {
              <div class="stack group">
                <span class="group-label">{{ group.label }}</span>
                @for (row of group.rows; track row.id) {
                  <div class="row-between item">
                    <div style="min-width: 0">
                      <a [routerLink]="row.link">{{ row.personName }}</a>
                      <span class="muted"> — {{ row.what }}</span>
                      <span class="type-tag type-tag-{{ row.type }}">{{ typeLabel(row.type) }}</span>
                    </div>
                    @if (row.since) {
                      <span class="text-sm muted">{{ sinceLabel(row.type) }} {{ row.since }}</span>
                    }
                  </div>
                }
              </div>
            }

            <div class="approve stack">
              <div class="field">
                <label for="announce-on">Present on or after</label>
                <select
                  id="announce-on"
                  [ngModel]="announceOn()"
                  (ngModelChange)="announceOn.set($event); confirming.set(false)"
                  [disabled]="busy()"
                >
                  @for (d of sundays; track d; let first = $first) {
                    <option [value]="d">{{ formatAnnounceOn(d) }}{{ first ? ' (coming Sunday)' : '' }}</option>
                  }
                </select>
              </div>

              @if (confirming()) {
                <div class="confirm stack">
                  <span class="text-sm">
                    Approve all <strong>{{ waitingCount() }}</strong>
                    item{{ waitingCount() === 1 ? '' : 's' }} above for
                    <strong>{{ formatAnnounceOn(announceOn()) }}</strong>? High councilors will see
                    {{ waitingCount() === 1 ? 'it' : 'them' }} from
                    {{ formatAnnounceOn(hcSeesFrom()) }} and can record
                    {{ waitingCount() === 1 ? 'it' : 'them' }} from that Sunday.
                  </span>
                  <div class="row">
                    <button class="btn btn-primary" [disabled]="busy()" (click)="approveAll()">
                      Yes, approve all
                    </button>
                    <button class="btn" [disabled]="busy()" (click)="confirming.set(false)">Cancel</button>
                  </div>
                </div>
              } @else {
                <button
                  type="button"
                  class="btn btn-primary btn-responsive"
                  [disabled]="busy()"
                  (click)="error.set(''); confirming.set(true)"
                >
                  Approve all {{ waitingCount() }} for announcement
                </button>
              }
            </div>
          </div>
        }

        @if (scheduled().length > 0) {
          <div class="card stack">
            <strong>Approved, waiting to be presented</strong>
            @for (sunday of scheduled(); track sunday.key) {
              <div class="stack group">
                <span class="group-label">{{ sunday.label }}</span>
                @for (row of sunday.rows; track row.id) {
                  <div class="row-between item">
                    <div style="min-width: 0">
                      <a [routerLink]="row.link">{{ row.personName }}</a>
                      <span class="muted"> — {{ row.what }}</span>
                      <span class="type-tag type-tag-{{ row.type }}">{{ typeLabel(row.type) }}</span>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .group { gap: 0.25rem; }
      .group + .group { padding-top: 0.5rem; border-top: 1px solid var(--border); }
      .group-label {
        font-size: 0.75rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--muted);
      }
      .item { align-items: baseline; padding: 0.2rem 0; }
      .approve { padding-top: 0.75rem; border-top: 1px solid var(--border); }
      .approve .field { max-width: 20rem; }
      .confirm {
        padding: 0.75rem;
        border-radius: 8px;
        border: 1px solid var(--primary);
        background: var(--bg);
        gap: 0.6rem;
      }
      .undo-bar { border-left: 3px solid var(--accent); }
      .error { color: var(--danger-text); }
      .type-tag {
        display: inline-block;
        margin-left: 0.4rem;
        padding: 0.1rem 0.5rem;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.02em;
        vertical-align: middle;
      }
      .type-tag-calling {
        background: color-mix(in srgb, var(--primary) 16%, var(--surface));
        color: var(--primary);
      }
      .type-tag-release {
        background: color-mix(in srgb, var(--release) 18%, var(--surface));
        color: var(--release);
      }
      .type-tag-advancement {
        background: color-mix(in srgb, var(--advancement) 16%, var(--surface));
        color: var(--advancement);
      }
    `,
  ],
})
export class AnnouncementsComponent {
  protected readonly authService = inject(AuthService);
  private readonly callingsService = inject(CallingsService);
  private readonly advancementsService = inject(PriesthoodAdvancementsService);
  private readonly announcementsService = inject(AnnouncementsService);

  protected readonly formatAnnounceOn = (iso: string) => formatAnnounceOn(iso);
  protected readonly typeLabel = (type: RowType) => TYPE_LABELS[type];
  protected readonly sundays = sundayChoices();

  protected readonly announceOn = signal(this.sundays[0]);
  protected readonly confirming = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly canApprove = computed(() => canApproveAnnouncements(this.authService.appUser()));

  private readonly callings = toSignal(this.callingsService.listWorkflows(), {
    initialValue: null,
  });
  private readonly advancements = toSignal(this.advancementsService.listWorkflows(), {
    initialValue: null,
  });

  protected readonly loading = computed(() => this.callings() === null || this.advancements() === null);

  private readonly waitingCallings = computed(() => (this.callings() ?? []).filter(callingAwaitsAnnouncement));
  private readonly waitingAdvancements = computed(() =>
    (this.advancements() ?? []).filter(advancementAwaitsAnnouncement),
  );

  protected readonly waitingCount = computed(
    () => this.waitingCallings().length + this.waitingAdvancements().length,
  );

  protected readonly waitingGroups = computed(() =>
    groupByUnit([
      ...this.waitingCallings().map((w) => ({ unit: w.unit, row: callingRow(w) })),
      ...this.waitingAdvancements().map((w) => ({ unit: w.unit, row: advancementRow(w) })),
    ]),
  );

  /** Approved and not yet presented anywhere, grouped by target Sunday. */
  protected readonly scheduled = computed(() => {
    const rows = [
      ...(this.callings() ?? []).filter((w) => w.status === 'announcement_approved').map(callingRow),
      ...(this.advancements() ?? []).filter((w) => w.status === 'announcement_approved').map(advancementRow),
    ];
    const today = stakeToday();
    const bySunday = new Map<string, Row[]>();
    for (const row of rows) {
      const key = row.announceOn ?? '';
      bySunday.set(key, [...(bySunday.get(key) ?? []), row]);
    }
    return [...bySunday.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, list]) => ({
        key,
        label: !key
          ? 'Any time'
          : key < today
            ? `${formatAnnounceOn(key)} (passed)`
            : formatAnnounceOn(key),
        rows: list,
      }));
  });

  protected readonly undoable = computed(() =>
    latestUndoableBatch(this.callings() ?? [], this.advancements() ?? []),
  );

  /** The Monday a high councilor first sees the chosen Sunday's items. */
  protected readonly hcSeesFrom = computed(() => {
    const from = addDays(this.announceOn(), -HC_NOTICE_DAYS);
    const today = stakeToday();
    return from < today ? today : from;
  });

  protected batchSize(batch: { callings: unknown[]; advancements: unknown[] }): number {
    return batch.callings.length + batch.advancements.length;
  }

  protected sinceLabel(type: RowType): string {
    if (type === 'release') return 'Released';
    if (type === 'advancement') return 'HC approved';
    return 'Accepted';
  }

  async approveAll(): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.announcementsService.approveAll(
        { callings: this.waitingCallings(), advancements: this.waitingAdvancements() },
        this.announceOn(),
        actor,
      );
      this.confirming.set(false);
    } catch (err) {
      this.error.set(this.describe(err));
    } finally {
      this.busy.set(false);
    }
  }

  async undo(): Promise<void> {
    const actor = this.authService.appUser();
    const batch = this.undoable();
    if (!actor || !batch) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.announcementsService.undoBatch(
        { callings: batch.callings, advancements: batch.advancements },
        batch.batchId,
        actor,
      );
    } catch (err) {
      this.error.set(this.describe(err));
    } finally {
      this.busy.set(false);
    }
  }

  private describe(err: unknown): string {
    if (err instanceof AnnouncementConflictError) return err.message;
    return err instanceof Error ? `Couldn't save: ${err.message}` : "Couldn't save. Try again.";
  }
}
