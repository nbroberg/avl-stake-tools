import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { Playbook } from '../models/playbook';

/**
 * Source of the playbook data. Deliberately a single read of the whole
 * document: the playbook is small, edited outside the app, and only ever
 * displayed whole.
 *
 * Storage for the real stake isn't wired up yet - only demo mode has data
 * (see core/demo/demo-playbook.service.ts). `null` means "not connected",
 * and the Playbook page says so. When a home for the real data is
 * settled (e.g. a single Firestore document loaded from a private repo),
 * only this method changes.
 */
@Injectable({ providedIn: 'root' })
export class PlaybookService {
  playbook(): Observable<Playbook | null> {
    return of(null);
  }
}
