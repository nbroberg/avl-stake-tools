import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { CallingsService } from '../core/callings.service';
import { PeopleService } from '../core/people.service';
import { PriesthoodAdvancementsService } from '../core/priesthood-advancements.service';
import { canAdvanceStatus, canLogSetApart, isHighCouncil, maySetApart } from '../core/roles';
import {
  advancementNeedsSustaining,
  canCombineSustainAndSetApart,
  isPersonPresentInUnit,
  needsOrdination,
  needsSetApart,
  needsSustaining,
  needsSustainingIn,
  outstandingByUnit,
} from '../core/sunday-visit';
import { stakeUnits } from '../core/units';
import { formatAnnounceOn, hcSundayPhase, stakeToday } from '../core/announcement';
import {
  ADVANCEMENT_OFFICES,
  ADVANCEMENT_TYPE_LABELS,
  type AppUser,
  type CallingWorkflow,
  type Person,
  type PriesthoodAdvancementWorkflow,
} from '../models/types';

/**
 * A councilor or presidency member picks the unit they're attending this
 * Sunday and sees exactly five things for it: new callings that still
 * need sustaining, releases that still need their vote of thanks, who's
 * ready to be set apart, priesthood advancements to sustain, and
 * advancements ready for ordination. Sustaining and setting apart get offered as one action for
 * a calling whenever this visit is both the last unit a stake-wide
 * calling needs and the room the person is actually in - see
 * core/sunday-visit.ts for that rule. Releases never combine with
 * setting apart. A priesthood advancement is sustained in the brother's
 * own unit first (one vote, no per-unit checklist), and only then listed
 * for ordination; the two never combine. Everything else
 * (proposing callings, HC votes, notes) stays on the workflow detail
 * page; this view exists only to answer "what do I do here today."
 *
 * Nothing appears here until the stake presidency has approved it for
 * announcement. For a high councilor, approved items also follow their
 * target Sunday (core/announcement.ts's hcSundayPhase): hidden until the
 * Monday before, then listed read-only so they can prepare, then
 * recordable from that Sunday on - and they stay listed if presenting is
 * delayed. The presidency sees every approved item and can record it any
 * time; the target Sunday is shown to them for reference only.
 */
@Component({
  selector: 'app-units',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="stack">
      <div>
        <h1 style="margin: 0 0 0.25rem">Units</h1>
        <p class="muted" style="margin: 0">
          Pick the unit you're attending to see what's outstanding there.
        </p>
      </div>

      <div class="card stack">
        @if (selectedUnit()) {
          <div class="row" style="justify-content: flex-end">
            <button type="button" class="btn text-sm" (click)="scriptView.set(!scriptView())">
              {{ scriptView() ? 'Show list view' : 'Show reading script' }}
            </button>
            <button type="button" class="btn text-sm" (click)="selectedUnit.set('')">
              Show all units
            </button>
          </div>
        }
        @for (row of unitsOutlook(); track row.unit.number) {
          <button
            type="button"
            class="unit-outlook-row"
            (click)="selectedUnit.set(row.unit.number)"
          >
            <strong>{{ row.unit.name }}</strong>
            <span class="row text-sm muted" style="gap: 1rem">
              @if (row.releases > 0) {
                <span>{{ row.releases }} release{{ row.releases === 1 ? '' : 's' }}</span>
              }
              @if (row.sustainings > 0) {
                <span>{{ row.sustainings }} sustaining{{ row.sustainings === 1 ? '' : 's' }}</span>
              }
              @if (row.setApart > 0) {
                <span>{{ row.setApart }} set apart</span>
              }
              @if (row.ordinations > 0) {
                <span>{{ row.ordinations }} ordination{{ row.ordinations === 1 ? '' : 's' }}</span>
              }
            </span>
          </button>
        }
      </div>

      @if (selectedUnit()) {
        @if (scriptView()) {
          <div class="card stack">
            @if (scriptReleases().length > 0) {
              <div class="stack">
                <strong>Releases</strong>
                <p style="margin: 0">
                  The following individuals have been released from their respective callings.
                  Those who wish to express appreciation for their service may do so by the
                  uplifted hand.
                </p>
                <ul style="margin: 0; padding-left: 1.25rem">
                  @for (row of scriptReleases(); track row.workflow.id) {
                    <li>
                      {{ row.workflow.personName }} — {{ row.workflow.callingName }}
                      @if (row.sundayNote) {
                        <span class="text-sm muted">({{ row.sundayNote }})</span>
                      }
                    </li>
                  }
                </ul>
              </div>
            }
            @if (scriptSustaining().length > 0) {
              <div class="stack">
                <strong>Sustainings</strong>
                <p style="margin: 0">
                  The following individuals have been called to serve in their respective
                  callings. Those in favor may manifest it by the uplifted hand. Those opposed,
                  if any, may manifest it.
                </p>
                <ul style="margin: 0; padding-left: 1.25rem">
                  @for (row of scriptSustaining(); track row.workflow.id) {
                    <li>
                      {{ row.workflow.personName }} — {{ row.workflow.callingName }}
                      @if (row.sundayNote) {
                        <span class="text-sm muted">({{ row.sundayNote }})</span>
                      }
                    </li>
                  }
                </ul>
              </div>
            }
            @if (scriptAdvancements().length > 0) {
              <div class="stack">
                <strong>Priesthood advancements</strong>
                <p style="margin: 0">
                  The following brethren have been found worthy to be ordained to the office shown.
                  Those who can sustain them may manifest it by the uplifted hand. Those opposed, if
                  any, may manifest it.
                </p>
                <ul style="margin: 0; padding-left: 1.25rem">
                  @for (row of scriptAdvancements(); track row.workflow.id) {
                    <li>
                      {{ row.workflow.personName }} — {{ ordinationPhrase(row.workflow) }}
                      @if (row.sundayNote) {
                        <span class="text-sm muted">({{ row.sundayNote }})</span>
                      }
                    </li>
                  }
                </ul>
              </div>
            }
            @if (scriptReleases().length === 0 && scriptSustaining().length === 0 && scriptAdvancements().length === 0) {
              <p class="text-sm muted" style="margin: 0">Nothing to read for this unit today.</p>
            } @else if (readableCount() > 0) {
              @if (confirmingMarkAllRead()) {
                <!-- Deliberate two-step: this advances every item above to
                     sustained in one shot, hard to unwind individually. -->
                <div class="confirm stack">
                  <span class="text-sm">
                    Mark all {{ readableCount() }} item{{ readableCount() === 1 ? '' : 's' }} above
                    as read and record the vote for each?
                  </span>
                  <div class="row">
                    <button class="btn btn-primary" [disabled]="busy()" (click)="markAllRead()">
                      Yes, mark all as read
                    </button>
                    <button class="btn" [disabled]="busy()" (click)="confirmingMarkAllRead.set(false)">
                      Cancel
                    </button>
                  </div>
                </div>
              } @else {
                <button
                  type="button"
                  class="btn btn-primary"
                  [disabled]="busy()"
                  (click)="confirmingMarkAllRead.set(true)"
                >
                  Mark all as read
                </button>
              }
            } @else {
              <span class="text-sm muted">Only the presidency or high council can record this.</span>
            }
          </div>
          @if (upcoming().length > 0) {
            <!-- A high councilor's preview week: what they'll present on
                 the coming Sunday, read-only until then. Kept out of the
                 script above so "Mark all as read" covers exactly what's
                 listed there. -->
            <div class="card stack">
              <strong>Coming up</strong>
              <ul style="margin: 0; padding-left: 1.25rem">
                @for (row of upcoming(); track row.id) {
                  <li>
                    {{ row.label }}
                    <span class="text-sm muted">({{ row.kind }}, {{ row.sundayNote }})</span>
                  </li>
                }
              </ul>
              <span class="text-sm muted">You can record these from that Sunday.</span>
            </div>
          }
        } @else {
          <div class="card stack">
            <strong>Releases</strong>
            @if (pendingReleases().length === 0) {
              <p class="text-sm muted" style="margin: 0">Nothing outstanding here.</p>
            }
            @for (row of pendingReleases(); track row.workflow.id) {
              <div class="row-between sunday-row">
                <div>
                  <a [routerLink]="['/callings', row.workflow.id]">{{ row.workflow.personName }}</a>
                  <span class="muted"> — {{ row.workflow.callingName }}</span>
                  @if (!row.workflow.unit) {
                    <p class="text-sm muted" style="margin: 0.15rem 0 0">
                      Stake-wide &middot; {{ row.sustainedCount }} of {{ stakeUnitsList.length }} units done
                    </p>
                  }
                  @if (row.sundayNote && !row.preview) {
                    <p class="text-sm muted" style="margin: 0.15rem 0 0">{{ row.sundayNote }}</p>
                  }
                </div>
                @if (row.preview) {
                  <span class="text-sm muted">{{ row.sundayNote }}</span>
                } @else if (row.canAct) {
                  <button class="btn btn-primary" [disabled]="busy()" (click)="sustainOnly(row.workflow)">
                    Record vote of thanks
                  </button>
                } @else {
                  <span class="text-sm muted">Only the presidency or high council can record this.</span>
                }
              </div>
            }
          </div>

          <div class="card stack">
            <strong>Needs sustaining</strong>
            @if (pendingSustaining().length === 0) {
              <p class="text-sm muted" style="margin: 0">Nothing outstanding here.</p>
            }
            @for (row of pendingSustaining(); track row.workflow.id) {
              <div class="row-between sunday-row">
                <div>
                  <a [routerLink]="['/callings', row.workflow.id]">{{ row.workflow.personName }}</a>
                  <span class="muted"> — {{ row.workflow.callingName }}</span>
                  @if (!row.workflow.unit) {
                    <p class="text-sm muted" style="margin: 0.15rem 0 0">
                      Stake-wide &middot; {{ row.sustainedCount }} of {{ stakeUnitsList.length }} units done
                    </p>
                  }
                  @if (row.sundayNote && !row.preview) {
                    <p class="text-sm muted" style="margin: 0.15rem 0 0">{{ row.sundayNote }}</p>
                  }
                </div>
                @if (row.preview) {
                  <span class="text-sm muted">{{ row.sundayNote }}</span>
                } @else if (row.canAct) {
                  <div class="row">
                    @if (row.canCombine) {
                      <button class="btn btn-primary" [disabled]="busy()" (click)="sustainAndSetApart(row.workflow)">
                        Sustain &amp; set apart
                      </button>
                      <button class="btn" [disabled]="busy()" (click)="sustainOnly(row.workflow)">
                        Sustain only
                      </button>
                    } @else {
                      <button class="btn btn-primary" [disabled]="busy()" (click)="sustainOnly(row.workflow)">
                        Mark sustained here
                      </button>
                    }
                  </div>
                } @else {
                  <span class="text-sm muted">Only the presidency or high council can record this.</span>
                }
              </div>
            }
          </div>
        }

        @if (!scriptView()) {
          <div class="card stack">
            <strong>Priesthood advancements to sustain</strong>
            @if (pendingAdvancementSustaining().length === 0) {
              <p class="text-sm muted" style="margin: 0">Nothing outstanding here.</p>
            }
            @for (row of pendingAdvancementSustaining(); track row.workflow.id) {
              <div class="row-between sunday-row">
                <div>
                  <a [routerLink]="['/advancements', row.workflow.id]">{{ row.workflow.personName }}</a>
                  <span class="muted"> — {{ ordinationPhrase(row.workflow) }}</span>
                  @if (row.sundayNote && !row.preview) {
                    <p class="text-sm muted" style="margin: 0.15rem 0 0">{{ row.sundayNote }}</p>
                  }
                </div>
                @if (row.preview) {
                  <span class="text-sm muted">{{ row.sundayNote }}</span>
                } @else if (row.canAct) {
                  <button class="btn btn-primary" [disabled]="busy()" (click)="sustainAdvancement(row.workflow)">
                    Mark sustained here
                  </button>
                } @else {
                  <span class="text-sm muted">Only the presidency or high council can record this.</span>
                }
              </div>
            }
          </div>
        }

        <div class="card stack">
          <strong>Needs setting apart</strong>
          @if (pendingSetApart().length === 0) {
            <p class="text-sm muted" style="margin: 0">Nothing outstanding here.</p>
          }
          @for (row of pendingSetApart(); track row.workflow.id) {
            <div class="row-between sunday-row">
              <div>
                <a [routerLink]="['/callings', row.workflow.id]">{{ row.workflow.personName }}</a>
                <span class="muted"> — {{ row.workflow.callingName }}</span>
                @if (row.workflow.status === 'recorded_in_lcr') {
                  <p class="text-sm muted" style="margin: 0.15rem 0 0">Awaiting setting apart</p>
                }
                @if (row.workflow.setApartAssignedTo) {
                  <p class="text-sm muted" style="margin: 0.15rem 0 0">
                    Assigned to {{ row.workflow.setApartAssignedTo }}
                  </p>
                }
              </div>
              @if (row.canAct) {
                <button class="btn btn-primary" [disabled]="busy()" (click)="setApart(row.workflow)">
                  Set apart
                </button>
              } @else if (isHighCouncil(authService.appUser()) && !maySetApart(authService.appUser(), row.workflow)) {
                <span class="text-sm muted">Set apart by the stake presidency.</span>
              } @else {
                <span class="text-sm muted">Only the presidency or high council can record this.</span>
              }
            </div>
          }
        </div>

        <div class="card stack">
          <strong>Ordinations pending</strong>
          @if (pendingOrdinations().length === 0) {
            <p class="text-sm muted" style="margin: 0">Nothing outstanding here.</p>
          }
          @for (row of pendingOrdinations(); track row.workflow.id) {
            <div class="row-between sunday-row">
              <div>
                <a [routerLink]="['/advancements', row.workflow.id]">{{ row.workflow.personName }}</a>
                <span class="muted"> — {{ advancementTypeLabels[row.workflow.advancementType] }}</span>
                @if (row.sundayNote && !row.preview) {
                  <p class="text-sm muted" style="margin: 0.15rem 0 0">{{ row.sundayNote }}</p>
                }
              </div>
              @if (row.preview) {
                <span class="text-sm muted">{{ row.sundayNote }}</span>
              } @else if (isHighCouncil(authService.appUser())) {
                @if (row.canAct) {
                  <button class="btn btn-primary" [disabled]="busy()" (click)="ordain(row.workflow)">
                    Ordain
                  </button>
                } @else {
                  <span class="text-sm muted">Only the presidency or high council can record this.</span>
                }
              } @else {
                <!-- The person who actually performs an ordination is
                     often a family member, not whoever's recording it -
                     the detail page's search picker handles that; a
                     one-click self-attributed button here would be wrong
                     most of the time. -->
                <a class="btn" [routerLink]="['/advancements', row.workflow.id]">
                  Record ordination
                </a>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .sunday-row { align-items: flex-start; padding: 0.5rem 0; border-top: 1px solid var(--border); }
      .sunday-row:first-of-type { border-top: none; padding-top: 0; }

      /* A plain button reset to look and lay out like a row, not a button -
         clicking it just selects the unit in place, no navigation. */
      .unit-outlook-row {
        all: unset;
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.5rem 0.75rem;
        width: 100%;
        box-sizing: border-box;
        padding: 0.5rem 0;
        border-top: 1px solid var(--border);
        cursor: pointer;
      }
      .unit-outlook-row:first-of-type { border-top: none; padding-top: 0; }
      .unit-outlook-row:hover, .unit-outlook-row:focus-visible { background: var(--bg); }

      .confirm {
        padding: 0.75rem;
        border-radius: 8px;
        border: 1px solid var(--primary);
        background: var(--bg);
        gap: 0.6rem;
      }
    `,
  ],
})
export class UnitsComponent {
  protected readonly authService = inject(AuthService);
  private readonly callingsService = inject(CallingsService);
  private readonly peopleService = inject(PeopleService);
  private readonly advancementsService = inject(PriesthoodAdvancementsService);
  private readonly route = inject(ActivatedRoute);

  protected readonly advancementTypeLabels = ADVANCEMENT_TYPE_LABELS;
  protected readonly isHighCouncil = isHighCouncil;
  protected readonly maySetApart = maySetApart;
  protected readonly stakeUnitsList = stakeUnits();
  // Pre-selected from the dashboard's per-unit outstanding summary
  // (?unit=<number>) so a tap there lands here already filtered.
  protected readonly selectedUnit = signal(this.route.snapshot.queryParamMap.get('unit') ?? '');
  protected readonly busy = signal(false);
  /** Toggles the Releases/Needs sustaining cards between the plain wording
   *  a clerk reads verbatim for stake business in the meeting (the default,
   *  since picking a unit almost always means "I'm about to read this") and
   *  the interactive worklist for acting on one item at a time. */
  protected readonly scriptView = signal(true);
  protected readonly confirmingMarkAllRead = signal(false);

  private readonly workflows = toSignal(this.callingsService.listWorkflows(), {
    initialValue: [] as CallingWorkflow[],
  });
  private readonly advancementWorkflows = toSignal(this.advancementsService.listWorkflows(), {
    initialValue: [] as PriesthoodAdvancementWorkflow[],
  });
  private readonly people = toSignal(this.peopleService.list(), {
    initialValue: [] as Person[],
  });
  private readonly peopleById = computed(() => new Map(this.people().map((p) => [p.id, p])));

  private personFor(w: { personId: string }): Person | null {
    return this.people().find((p) => p.id === w.personId) ?? null;
  }

  /** Stake-wide summary of what's outstanding in each unit - lists every
   *  unit (even ones with nothing pending) so this doubles as the unit
   *  picker now that the dropdown is gone. Once a unit is picked, this
   *  narrows to just that unit so the outlook doesn't keep listing
   *  unrelated units alongside the detail cards below. */
  protected readonly unitsOutlook = computed(() => {
    const unit = this.selectedUnit();
    return outstandingByUnit(
      this.workflows(),
      this.advancementWorkflows(),
      this.peopleById(),
      (w) => this.phaseFor(w) !== 'hidden',
    ).filter((row) => !unit || row.unit.number === unit);
  });

  /** Shared eligibility for anything (calling or release) that still
   *  needs sustaining in `unit` - split into pendingSustaining and
   *  pendingReleases below by workflowType. */
  private eligibleForSustaining(unit: string) {
    const actor = this.authService.appUser();
    return this.workflows()
      .filter((w) => needsSustaining(w))
      .filter((w) => needsSustainingIn(w, unit))
      .filter((w) => this.phaseFor(w) !== 'hidden')
      .map((w) => {
        const preview = this.phaseFor(w) === 'preview';
        return {
          workflow: w,
          sustainedCount: w.sustainedInUnits?.length ?? 0,
          // Only offer the combined action to someone the handbook lets
          // set this calling apart - otherwise it's "Mark sustained here".
          canCombine: canCombineSustainAndSetApart(w, this.personFor(w), unit) && maySetApart(actor, w),
          canAct: !preview && canAdvanceStatus(actor, w.status, 'sustained'),
          preview,
          sundayNote: this.sundayNote(w),
        };
      });
  }

  /** Today in the stake's own time zone - see core/announcement.ts. */
  private readonly today = stakeToday();

  /**
   * Where an item sits in the high council's announcement window. The
   * presidency isn't held to the target Sunday, so for them everything
   * approved is simply 'ready'.
   */
  private phaseFor(w: { status: string; announceOn?: string }) {
    if (!isHighCouncil(this.authService.appUser())) return 'ready' as const;
    return hcSundayPhase(w, this.today);
  }

  /** "Presenting Sun, Dec 6" while an item's Sunday is still ahead -
   *  empty once it's here (or for an item approved with no date). */
  private sundayNote(w: { status: string; announceOn?: string }): string {
    if (w.status !== 'announcement_approved' || !w.announceOn || w.announceOn <= this.today) return '';
    return `Presenting ${formatAnnounceOn(w.announceOn)}`;
  }

  protected readonly pendingSustaining = computed(() => {
    const unit = this.selectedUnit();
    if (!unit) return [];
    return this.eligibleForSustaining(unit).filter((row) => row.workflow.workflowType === 'calling');
  });

  protected readonly pendingReleases = computed(() => {
    const unit = this.selectedUnit();
    if (!unit) return [];
    return this.eligibleForSustaining(unit).filter((row) => row.workflow.workflowType === 'release');
  });

  /** How many items on the script the signed-in user is actually allowed
   *  to record - drives whether "Mark all as read" appears at all. */
  protected readonly readableCount = computed(
    () =>
      [...this.scriptReleases(), ...this.scriptSustaining(), ...this.scriptAdvancements()].filter(
        (row) => row.canAct,
      ).length,
  );

  /** The reading script: what can be presented today. A high councilor's
   *  preview-week items are listed separately (upcoming) instead. */
  protected readonly scriptReleases = computed(() => this.pendingReleases().filter((row) => !row.preview));
  protected readonly scriptSustaining = computed(() => this.pendingSustaining().filter((row) => !row.preview));

  protected readonly scriptAdvancements = computed(() =>
    this.pendingAdvancementSustaining().filter((row) => !row.preview),
  );

  protected readonly upcoming = computed(() => [
    ...[...this.pendingReleases(), ...this.pendingSustaining()]
      .filter((row) => row.preview)
      .map((row) => ({
        id: row.workflow.id,
        label: `${row.workflow.personName} — ${row.workflow.callingName}`,
        kind: row.workflow.workflowType === 'release' ? 'release' : 'sustaining',
        sundayNote: row.sundayNote,
      })),
    ...this.pendingAdvancementSustaining()
      .filter((row) => row.preview)
      .map((row) => ({
        id: row.workflow.id,
        label: `${row.workflow.personName} — ${this.ordinationPhrase(row.workflow)}`,
        kind: 'priesthood advancement',
        sundayNote: row.sundayNote,
      })),
  ]);

  /** "to be ordained an elder" / "to be ordained a high priest". */
  protected ordinationPhrase(w: PriesthoodAdvancementWorkflow): string {
    const office = ADVANCEMENT_OFFICES[w.advancementType].to.toLowerCase();
    return `to be ordained ${/^[aeiou]/.test(office) ? 'an' : 'a'} ${office}`;
  }

  /** Approved advancements still to be sustained, for a brother whose
   *  unit this is. Same announcement window as callings. */
  protected readonly pendingAdvancementSustaining = computed(() => {
    const unit = this.selectedUnit();
    if (!unit) return [];
    const actor = this.authService.appUser();
    return this.advancementWorkflows()
      .filter((w) => advancementNeedsSustaining(w))
      .filter((w) => isPersonPresentInUnit(w, this.personFor(w), unit))
      .filter((w) => this.phaseFor(w) !== 'hidden')
      .map((w) => {
        const preview = this.phaseFor(w) === 'preview';
        return {
          workflow: w,
          canAct: !preview && canAdvanceStatus(actor, w.status, 'sustained'),
          preview,
          sundayNote: this.sundayNote(w),
        };
      });
  });

  protected readonly pendingSetApart = computed(() => {
    const unit = this.selectedUnit();
    if (!unit) return [];
    const actor = this.authService.appUser();
    return this.workflows()
      .filter((w) => needsSetApart(w))
      .filter((w) => isPersonPresentInUnit(w, this.personFor(w), unit))
      .map((w) => ({
        workflow: w,
        canAct: canLogSetApart(actor, w),
      }));
  });

  protected readonly pendingOrdinations = computed(() => {
    const unit = this.selectedUnit();
    if (!unit) return [];
    const actor = this.authService.appUser();
    return this.advancementWorkflows()
      .filter((w) => needsOrdination(w))
      .filter((w) => isPersonPresentInUnit(w, this.personFor(w), unit))
      .filter((w) => this.phaseFor(w) !== 'hidden')
      .map((w) => {
        const preview = this.phaseFor(w) === 'preview';
        return {
          workflow: w,
          canAct: !preview && canAdvanceStatus(actor, w.status, 'ordained'),
          preview,
          sundayNote: this.sundayNote(w),
        };
      });
  });

  async sustainAndSetApart(w: CallingWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      const unit = w.unit ? undefined : this.selectedUnit();
      await this.callingsService.sustainAndSetApart(w, unit, actor);
    } finally {
      this.busy.set(false);
    }
  }

  async sustainOnly(w: CallingWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.advanceToSustained(w, actor);
    } finally {
      this.busy.set(false);
    }
  }

  /** The action behind both a single row's "Sustain only"/"Record vote of
   *  thanks" button and the script view's bulk "Mark all as read" - a
   *  stake-wide workflow (no `unit`) needs this unit added to its own
   *  per-unit tally instead of a flat status advance. */
  private async advanceToSustained(w: CallingWorkflow, actor: AppUser): Promise<void> {
    if (w.unit) {
      await this.callingsService.advanceStatus(w, 'sustained', actor);
    } else {
      await this.callingsService.markUnitSustained(w, this.selectedUnit(), actor);
    }
  }

  /** Records the vote for every readable item on the script in one shot -
   *  the in-meeting shortcut for "we just read all of this out loud."
   *  Skips any row the signed-in user isn't allowed to record (rare: a
   *  mixed-permission list isn't expected in practice, but this stays
   *  safe if it ever happens) rather than failing the whole batch. */
  async markAllRead(): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    const rows = [...this.scriptReleases(), ...this.scriptSustaining()].filter((row) => row.canAct);
    const advancements = this.scriptAdvancements().filter((row) => row.canAct);
    if (rows.length === 0 && advancements.length === 0) return;
    this.busy.set(true);
    try {
      for (const row of rows) {
        await this.advanceToSustained(row.workflow, actor);
      }
      for (const row of advancements) {
        await this.advancementsService.advanceStatus(row.workflow, 'sustained', actor);
      }
    } finally {
      this.busy.set(false);
      this.confirmingMarkAllRead.set(false);
    }
  }

  async setApart(w: CallingWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.callingsService.logSetApart(w, actor, actor.displayName);
    } finally {
      this.busy.set(false);
    }
  }

  async sustainAdvancement(w: PriesthoodAdvancementWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.advancementsService.advanceStatus(w, 'sustained', actor);
    } finally {
      this.busy.set(false);
    }
  }

  async ordain(w: PriesthoodAdvancementWorkflow): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.busy.set(true);
    try {
      await this.advancementsService.advanceStatus(w, 'ordained', actor, {
        ordainedBy: actor.displayName,
      });
    } finally {
      this.busy.set(false);
    }
  }
}
