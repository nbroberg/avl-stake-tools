import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { CallingsService } from '../core/callings.service';
import { PriesthoodAdvancementsService } from '../core/priesthood-advancements.service';
import { RosterSyncService } from '../core/roster-sync.service';
import {
  advancementAwaitsResponseFrom,
  callingAwaitsResponseFrom,
} from '../core/hc-vote';
import { isHighCouncil, isPresidency } from '../core/roles';
import { advancementAwaitsAnnouncement, callingAwaitsAnnouncement } from '../core/announcement';
import {
  isOpenSetApartForHighCouncil,
  isSetApartAssignedTo,
  needsSetApart,
  setApartAssignee,
} from '../core/sunday-visit';
import type { PriesthoodAdvancementWorkflow, RosterSyncStatus } from '../models/types';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink],
  styles: [
    `
      .call-to-action {
        display: block;
        padding: 0.9rem;
        border-radius: 10px;
        border: 1px solid var(--primary);
        border-left-width: 4px;
        background: var(--surface);
        text-decoration: none;
        color: inherit;
      }
      .cta-count {
        font-size: 1.6rem;
        font-weight: 600;
        color: var(--primary);
        line-height: 1.1;
      }
    `,
  ],
  template: `
    <div class="stack">
      <h1 style="margin-bottom: 0">
        Welcome{{ authService.appUser() ? ', ' + authService.appUser()!.displayName : '' }}
      </h1>

      @if (isPresidency(authService.appUser()) && rosterSyncPending()) {
        <div class="card stack" style="border-left: 3px solid var(--warn)">
          <strong>Roster sync required</strong>
          <p class="text-sm muted" style="margin: 0">
            A workflow was recorded in LCR, so the local roster may be behind. Re-run the LCR
            sync, then mark it done here.
          </p>
          <button class="btn btn-responsive" [disabled]="clearingSync()" (click)="clearRosterSync()">
            Mark roster synced
          </button>
        </div>
      }

      <!-- A high councilor signing in has one question: what needs me? Answer
           it before the generic navigation, and say so plainly when the
           answer is "nothing". -->
      @if (isHighCouncil(authService.appUser())) {
        @if (awaitingCount() > 0) {
          <a class="call-to-action" routerLink="/assignments">
            <div class="cta-count">{{ awaitingCount() }}</div>
            <strong>
              {{ awaitingCount() === 1 ? 'proposal awaits' : 'proposals await' }} your response
            </strong>
            <div class="muted text-sm">
              Review and record your approval, or raise a concern.
            </div>
          </a>
        }
        @if (awaitingAdvancementCount() > 0) {
          <a class="call-to-action" routerLink="/assignments">
            <div class="cta-count">{{ awaitingAdvancementCount() }}</div>
            <strong>
              priesthood {{ awaitingAdvancementCount() === 1 ? 'advancement awaits' : 'advancements await' }}
              your response
            </strong>
            <div class="muted text-sm">
              Review and record your approval, or raise a concern.
            </div>
          </a>
        }
        @if (mySetApartCount() > 0) {
          <a class="call-to-action" routerLink="/assignments">
            <div class="cta-count">{{ mySetApartCount() }}</div>
            <strong>
              {{ mySetApartCount() === 1 ? 'person is' : 'people are' }} assigned to you to set apart
            </strong>
            <div class="muted text-sm">Record it once it's done.</div>
          </a>
        }
        @if (openSetApartCount() > 0) {
          <a class="call-to-action" routerLink="/assignments">
            <div class="cta-count">{{ openSetApartCount() }}</div>
            <strong>
              {{ openSetApartCount() === 1 ? 'person is' : 'people are' }} ready to be set apart
            </strong>
            <div class="muted text-sm">Sustained, and no one has been assigned yet.</div>
          </a>
        }
        @if (awaitingCount() === 0 && awaitingAdvancementCount() === 0 && mySetApartCount() === 0) {
          <p class="muted">Nothing is waiting on you right now.</p>
        }
      } @else {
        @if (isPresidency(authService.appUser()) && waitingForAnnouncement() > 0) {
          <a class="call-to-action" routerLink="/announcements">
            <div class="cta-count">{{ waitingForAnnouncement() }}</div>
            <strong>
              {{ waitingForAnnouncement() === 1 ? 'item is' : 'items are' }} waiting for announcement
              approval
            </strong>
            <div class="muted text-sm">Approve them all at once and pick the Sunday.</div>
          </a>
        }
        @if (isPresidency(authService.appUser()) && unassignedSetApartCount() > 0) {
          <a class="call-to-action" routerLink="/assignments">
            <div class="cta-count">{{ unassignedSetApartCount() }}</div>
            <strong>
              {{ unassignedSetApartCount() === 1 ? 'person needs' : 'people need' }} someone assigned to
              set them apart
            </strong>
            <div class="muted text-sm">Assign a presidency member or high councilor.</div>
          </a>
        }
        @if (isPresidency(authService.appUser()) && mySetApartCount() > 0) {
          <a class="call-to-action" routerLink="/assignments">
            <div class="cta-count">{{ mySetApartCount() }}</div>
            <strong>
              {{ mySetApartCount() === 1 ? 'person is' : 'people are' }} assigned to you to set apart
            </strong>
            <div class="muted text-sm">Record it once it's done.</div>
          </a>
        }
        <p class="muted">Pick a workflow to get started.</p>
      }

      <div class="stack">
        <a class="list-item" routerLink="/units">
          <strong>Units</strong>
          <div class="muted text-sm">See what's outstanding per unit, and record it there.</div>
        </a>
        <a class="list-item" routerLink="/assignments">
          <strong>Assignments</strong>
          <div class="muted text-sm">
            Your outstanding votes, interviews and set-aparts, plus everything outstanding stake-wide.
          </div>
        </a>
        <a class="list-item" routerLink="/callings">
          <strong>Callings &amp; Releases</strong>
          <div class="muted text-sm">Track proposed callings and releases through completion.</div>
        </a>
        <a class="list-item" routerLink="/advancements">
          <strong>Priesthood Advancements</strong>
          <div class="muted text-sm">Track Priest→Elder and Elder→High Priest approvals.</div>
        </a>
        <a class="list-item" routerLink="/help">
          <strong>Help</strong>
          <div class="muted text-sm">How to use this app - roles, workflows, voting, and more.</div>
        </a>
      </div>
    </div>
  `,
})
export class DashboardComponent {
  protected readonly authService = inject(AuthService);
  protected readonly isHighCouncil = isHighCouncil;
  protected readonly isPresidency = isPresidency;

  private readonly rosterSyncService = inject(RosterSyncService);
  private readonly rosterSync = toSignal(this.rosterSyncService.watch(), {
    initialValue: null as RosterSyncStatus | null,
  });
  protected readonly rosterSyncPending = computed(() => this.rosterSync()?.pending === true);
  protected readonly clearingSync = signal(false);

  private readonly callingsService = inject(CallingsService);
  private readonly workflows = toSignal(this.callingsService.listWorkflows(), {
    initialValue: [],
  });

  private readonly advancementsService = inject(PriesthoodAdvancementsService);
  private readonly advancementWorkflows = toSignal(this.advancementsService.listWorkflows(), {
    initialValue: [] as PriesthoodAdvancementWorkflow[],
  });

  protected readonly waitingForAnnouncement = computed(
    () =>
      this.workflows().filter(callingAwaitsAnnouncement).length +
      this.advancementWorkflows().filter(advancementAwaitsAnnouncement).length,
  );

  protected readonly awaitingCount = computed(() => {
    const user = this.authService.appUser();
    return this.workflows().filter((w) => callingAwaitsResponseFrom(w, user)).length;
  });

  protected readonly mySetApartCount = computed(() => {
    const user = this.authService.appUser();
    return this.workflows().filter((w) => isSetApartAssignedTo(w, user)).length;
  });

  protected readonly openSetApartCount = computed(
    () => this.workflows().filter(isOpenSetApartForHighCouncil).length,
  );

  protected readonly unassignedSetApartCount = computed(
    () => this.workflows().filter((w) => needsSetApart(w) && !setApartAssignee(w)).length,
  );

  protected readonly awaitingAdvancementCount = computed(() => {
    const user = this.authService.appUser();
    return this.advancementWorkflows().filter((w) => advancementAwaitsResponseFrom(w, user))
      .length;
  });

  async clearRosterSync(): Promise<void> {
    const actor = this.authService.appUser();
    if (!actor) return;
    this.clearingSync.set(true);
    try {
      await this.rosterSyncService.clear(actor);
    } finally {
      this.clearingSync.set(false);
    }
  }
}
