import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Observable } from 'rxjs';

import { debounced } from '../../../core/util/debounced';
import { valueOr } from '../../../core/util/resource-value';
import { searchTerm } from '../../../core/util/search-term';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { SearchField } from '../../../shared/ui/search-field';
import { SectionProblem } from '../../../shared/ui/section-problem';

export interface LinkOption {
  id: string;
  label: string;
  detail: string;
}

@Component({
  selector: 'vm-link-dialog',
  imports: [TranslocoPipe, FormDialog, SearchField, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './link-dialog.html',
})
export class LinkDialog {
  readonly open = model(false);
  readonly titleKey = input.required<string>();
  readonly titleParams = input<Record<string, unknown>>({});
  readonly searchKey = input.required<string>();
  readonly noMatchKey = input.required<string>();
  readonly load = input.required<(q: string) => Observable<LinkOption[]>>();
  readonly busy = input(false);
  readonly chosen = output<string>();

  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly choice = signal('');
  protected readonly options = rxResource({
    params: () => (this.open() ? { q: searchTerm(this.query()) } : undefined),
    stream: ({ params }) => this.load()(params.q),
  });
  protected readonly items = computed(() => valueOr(this.options, []));
  protected readonly selected = computed(() => this.items().some((item) => item.id === this.choice()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.search.set('');
        this.choice.set('');
      });
    });
  }
}
