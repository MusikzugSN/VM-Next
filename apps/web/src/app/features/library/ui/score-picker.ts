import { FOLDER_NUMBER_MAX } from '@vm-web/shared';
import { ChangeDetectionStrategy, Component, effect, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import type { ScoreCandidate } from '@vm-web/shared';
import { of, type Observable } from 'rxjs';

import { VmButton, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { debounced } from '../../../core/util/debounced';
import { SearchField } from '../../../shared/ui/search-field';
import { selectOr } from '../../../core/util/resource-value';
import { FormProblems } from '../../../shared/ui/form-problems';

export interface CandidatePage {
  items: ScoreCandidate[];
  suggestedNumber?: string | null;
}

export interface PickedScore {
  score: ScoreCandidate;
  number: string;
}

@Component({
  selector: 'vm-score-picker',
  imports: [FormProblems, VmField, VmFieldLabel, NgIcon, TranslocoPipe, VmButton, VmInput, SearchField],
  viewProviders: [provideIcons({ lucidePlus })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  templateUrl: './score-picker.html',
})
export class ScorePicker {
  readonly fetch = input.required<(q: string) => Observable<CandidatePage>>();
  readonly numbered = input(false);
  readonly add = input.required<(picked: PickedScore) => Promise<boolean> | boolean>();

  protected readonly search = signal('');
  protected readonly numberMax = FOLDER_NUMBER_MAX;
  protected readonly query = debounced(this.search);
  protected readonly number = signal('');
  protected readonly busy = signal(false);

  protected readonly results = rxResource({
    params: () => ({ q: this.query().trim(), fetch: this.fetch() }),
    stream: ({ params }) => (params.q ? params.fetch(params.q) : of<CandidatePage>({ items: [] })),
  });

  constructor() {
    effect(() => {
      const suggested = selectOr(this.results, (v) => v.suggestedNumber, null);
      if (suggested && !untracked(this.number).trim()) this.number.set(suggested);
    });
  }

  protected async pick(score: ScoreCandidate): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const added = await this.add()({ score, number: this.number().trim() });
      if (!added) return;
      this.number.set('');
      this.results.reload();
    } finally {
      this.busy.set(false);
    }
  }
}
