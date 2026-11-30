import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import type { PlaybookService } from '../playbook.service';
import type { Playbook } from '../../models/playbook';
import { DEMO_PLAYBOOK } from './demo-playbook';

@Injectable()
export class DemoPlaybookService implements Pick<PlaybookService, 'playbook'> {
  playbook(): Observable<Playbook | null> {
    return of(DEMO_PLAYBOOK);
  }
}
