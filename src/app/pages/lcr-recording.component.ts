import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { CallingsService } from '../core/callings.service';
import { PriesthoodAdvancementsService } from '../core/priesthood-advancements.service';
import { canRecordInLcr, canUndoRecordInLcr, isPresidency } from '../core/roles';
import {
  isFullySustained,
  isRecordedNotComplete,
  needsLcrRecording,
  requiredUnitsFor,
} from '../core/sunday-visit';
import { workflowScopeLabel } from '../core/units';
import { formatTimestamp } from '../core/calling-status';
import {
  ADVANCEMENT_TYPE_LABELS,
  type CallingWorkflow,
  type PriesthoodAdvancementWorkflow,
} from '../models/types';

/**
 * Stake Presidency-only worklist: every calling or release at least one
 * unit has sustained but LCR hasn't recorded yet, and every priesthood
 * advancement that's been ordained but not recorded. Cards carry the same
 * colour coding as Callings & Releases (navy calling, orange release),
 * with advancements in their own violet. Recording is done
 * manually in LCR outside this app - marking it here only records that
 * it happened, when, and by whom (via the audit history), and
 * deliberately doesn't close the workflow by itself (see
 * CallingsService.recordInLcr and core/calling-status.ts's Finalizing
 * design). A workflow's own detail page has the same Mark recorded/Undo
 * control - this page just gathers everything waiting on it in one
 * place, the way Callings & Releases gathers everything waiting on a
 * High Council vote.
 */
@Component({
  selector: 'app-lcr-recording',
  standalone: true,
  imports: [FormsModule, RouterLink],
  styles: [
    `
      /* Same whole-card shading as the Callings & Releases list, so a
         calling, a release and an advancement read apart at a glance. */
      .card.type-calling {
        background: color-mix(in srgb, var(--primary) 6%, var(--surface));
        border-left: 4px solid var(--primary);
      }
      .card.type-release {
        background: color-mix(in srgb, var(--release) 8%, var(--surface));
        border-left: 4px solid var(--release);
      }
      .card.type-advancement {
        background: color-mix(in srgb, var(--advancement) 8%, var(--surface));
        border-left: 4px solid var(--advancement);
      }
    `,
  ],
  template: `
    <div class="stack">
      <h1 style="margin: 0">LCR Recording</h1>

      @if (!isPresidency(authService.appUser())) {
        <p class="muted">This page is for the Stake Presidency.</p>
      } @else {
        <p class="muted" style="margin: 0">
          Callings and releases at least one unit has sustained, and priesthood advancements
          that have been ordained, not yet marked as recorded in LCR. Recording itself still
          happens in LCR - marking it here just records that it happened.
        </p>

        @if (workflows() === null || advancements() === null) {
          <p class="muted">Loading…</p>
        } @else if (readyToRecord().length === 0 && advancementsToRecord().length === 0) {
          <p class="muted">Nothing waiting on LCR recording right now.</p>
        }

        <div class="stack">
          @for (w of readyToRecord(); track w.id) {
            <div class="card row-between type-{{ w.workflowType }}">
              <div style="min-width: 0">
                <strong>{{ w.callingName }}</strong>
                <div class="muted text-sm">
                  {{ w.personName }} &middot; {{ workflowScopeLabel(w.unit) }} &middot;
                  {{ w.workflowType === 'release' ? 'Release' : 'Calling' }}
                </div>
                <div class="muted text-sm">
                  {{ sustainedCount(w) }} of {{ requiredUnitCount(w) }} units sustained
                </div>
              </div>
              <div class="row" style="flex-wrap: wrap">
                <a class="btn text-sm" [routerLink]="['/callings', w.id]">View</a>
                @if (canRecordInLcr(authService.appUser())) {
                  <button class="btn btn-primary" [disabled]="busy()" (click)="recordInLcr(w)">
                    Mark recorded
                  </button>
                }
              </div>
            </div>
          }
          @for (a of advancementsToRecord(); track a.id) {
            <div class="card row-between type-advancement">
              <div style="min-width: 0">
                <strong>{{ advancementTypeLabels[a.advancementType] }}</strong>
                <div class="muted text-sm">
                  {{ a.personName }} &middot; {{ workflowScopeLabel(a.unit) }} &middot; Priesthood advancement
                </div>
                <div class="muted text-sm">
                  Ordained{{ a.ordainedDate ? ' ' + formatTimestamp(a.ordainedDate) : '' }}{{
                    a.ordainedBy ? ' by ' + a.ordainedBy : ''
                  }}
                </div>
              </div>
              <div class="row" style="flex-wrap: wrap">
                <a class="btn text-sm" [routerLink]="['/advancements', a.id]">View</a>
                @if (canRecordInLcr(authService.appUser())) {
                  <button class="btn btn-primary" [disabled]="busy()" (click)="recordAdvancementInLcr(a)">
                    Mark recorded
                  </button>
                }
              </div>
            </div>
          }
        </div>

        <label class="row text-sm muted" style="gap: 0.5rem; min-height: var(--tap)">
          <input type="checkbox" [ngModel]="showRecorded()" (ngModelChange)="showRecorded.set($event)" />
          Show recorded, not yet complete
        </label>

        @if (showRecorded()) {
          <div class="stack">
            @if (recordedNotComplete().length === 0) {
              <p class="text-sm muted" style="margin: 0">Nothing recorded and still open.</p>
            }
            @for (w of recordedNotComplete(); track w.id) {
              <div class="card row-between type-{{ w.workflowType }}">
                <div style="min-width: 0">
                  <strong>{{ w.callingName }}</strong>
                  <div class="muted text-sm">
                    {{ w.personName }} &middot; {{ workflowScopeLabel(w.unit) }}
                  </div>
                  <div class="muted text-sm">Recorded on {{ formatTimestamp(w.recordedDate) }}</div>
                  <!-- Recorded ahead of the last unit's vote is legitimate,
                       but it's the reason the workflow is still open - say
                       so here rather than leaving it looking stuck. -->
                  @if (!isFullySustained(w)) {
                    <div class="muted text-sm">
                      Still sustaining - {{ sustainedCount(w) }} of
                      {{ requiredUnitCount(w) }} units
                    </div>
                  }
                </div>
                <div class="row" style="flex-wrap: wrap">
                  <a class="btn text-sm" [routerLink]="['/callings', w.id]">View</a>
                  @if (canUndoRecordInLcr(authService.appUser())) {
                    <button class="btn" [disabled]="busy()" (click)="undoRecordInLcr(w)">Undo</button>
                  }
                </div>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class LcrRecordingComponent {
  protected readonly authService = inject(AuthService);
  protected readonly isPresidency = isPresidency;
  protected readonly canRecordInLcr = canRecordInLcr;
  protected readonly canUndoRecordInLcr = canUndoRecordInLcr;
  protected readonly workflowScopeLabel = workflowScopeLabel;
  protected readonly formatTimestamp = formatTimestamp;
  protected readonly isFullySustained = isFullySustained;
  protected readonly advancementTypeLabels = ADVANCEMENT_TYPE_LABELS;
  protected readonly showRecorded = signal(false);
  protected readonly busy = signal(false);

  private readonly callingsService = inject(CallingsService);
  protected readonly workflows = toSignal(this.callingsService.listWorkflows(), {
    initialValue: null,
  });

  /** At least one unit has sustained (status only reaches `sustained` or
   *  `set_apart` once that's true) and LCR hasn't recorded it yet. */
  protected readonly readyToRecord = computed(() =>
    (this.workflows() ?? []).filter(needsLcrRecording),
  );

  private readonly advancementsService = inject(PriesthoodAdvancementsService);
  protected readonly advancements = toSignal(this.advancementsService.listWorkflows(), {
    initialValue: null,
  });

  /** Ordained, not yet recorded. Recording an advancement closes it on
   *  the spot (PriesthoodAdvancementsService.advanceStatus), so it never
   *  sits on the "recorded, not yet complete" shelf below; a mistaken mark
   *  is rolled back from the advancement's own page. */
  protected readonly advancementsToRecord = computed(() =>
    (this.advancements() ?? []).filter((a) => a.status === 'ordained'),
  );

  /** Recorded, but not yet fully closed - the undo shelf. */
  protected readonly recordedNotComplete = computed(() =>
    (this.workflows() ?? []).filter(isRecordedNotComplete),
  );

  protected sustainedCount(w: CallingWorkflow): number {
    return (w.sustainedInUnits ?? []).length;
  }

  protected requiredUnitCount(w: CallingWorkflow): number {
    return requiredUnitsFor(w).length;
  }

  async recordInLcr(w: CallingWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.callingsService.recordInLcr(w, actor);
    } finally {
      this.busy.set(false);
    }
  }

  async recordAdvancementInLcr(a: PriesthoodAdvancementWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.advancementsService.advanceStatus(a, 'recorded_in_lcr', actor);
    } finally {
      this.busy.set(false);
    }
  }

  async undoRecordInLcr(w: CallingWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.callingsService.undoRecordInLcr(w, actor);
    } finally {
      this.busy.set(false);
    }
  }
}
