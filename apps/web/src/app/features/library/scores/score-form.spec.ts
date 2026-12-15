import { TestBed } from '@angular/core/testing';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { LibraryOptions } from '../library-options';
import { ScoreForm } from './score-form';

describe('ScoreForm (N-1, N-2)', () => {
  it('stacks its cards with the page gap', () => {
    TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: {} }, { provide: ActionRunner, useValue: {} }, { provide: LibraryOptions, useValue: {} }] });
    TestBed.overrideComponent(ScoreForm, { set: { template: '', templateUrl: undefined, imports: [] } });
    const fixture = TestBed.createComponent(ScoreForm);
    expect([...(fixture.nativeElement as HTMLElement).classList]).toEqual(expect.arrayContaining(['flex', 'flex-col', 'gap-6']));
  });
});
