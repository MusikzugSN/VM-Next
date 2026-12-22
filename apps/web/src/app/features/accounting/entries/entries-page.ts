import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, entriesResponseSchema, ENTRY_VIEWS, type EntriesResponse, type EntryView } from '@vm-web/shared';
import { VmButton, VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';
import { tap } from 'rxjs';

import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ViewportService } from '../../../core/layout/viewport';
import { debounced } from '../../../core/util/debounced';
import { valueOr } from '../../../core/util/resource-value';
import { searchTerm } from '../../../core/util/search-term';
import { ListState } from '../../../shared/ui/list-state';
import { SearchField } from '../../../shared/ui/search-field';
import { TabNav, type Tab } from '../../../shared/ui/tab-nav';
import { accountingOptions } from '../ui/accounting-options';
import { EuroPipe } from '../ui/euro.pipe';
import { CreateEntryButtons } from './create-entry-buttons';
import { EntryList } from './entry-list';
import { periodRange, periodsSince } from './periods';

type Sort = 'newest' | 'oldest';

@Component({
  selector: 'vm-entries-page',
  imports: [DatePipe, TranslocoPipe, PluralPipe, VmButton, VmField, VmFieldLabel, VmSelect, ListState, SearchField, TabNav, CreateEntryButtons, EntryList, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entries-page.html',
})
export class EntriesPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly viewport = inject(ViewportService);

  readonly tab = input<string>();
  readonly account = input<string>();
  readonly period = input<string>();
  readonly sort = input<string>();

  protected readonly path = APP_ROUTES.accounting.entries;
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly view = computed<EntryView>(() => ENTRY_VIEWS.find((view) => view === this.tab()) ?? 'all');
  protected readonly order = computed<Sort>(() => (this.sort() === 'oldest' ? 'oldest' : 'newest'));
  protected readonly options = accountingOptions();
  protected readonly accounts = computed(() => valueOr(this.options, null)?.accounts ?? []);
  protected readonly periods = computed(() => {
    const options = valueOr(this.options, null);
    if (!options?.accounts.length) return [];
    const first = options.accounts.map((account) => account.openingOn).sort()[0];
    return periodsSince(first, options.today);
  });
  protected readonly filtered = computed(() => !!(this.account() || this.period() || searchTerm(this.search())));
  protected readonly summary = signal<Pick<EntriesResponse, 'total' | 'counts'> | null>(null);
  protected readonly list = cursorList({
    params: () => ({ q: searchTerm(this.query()), view: this.view(), accountId: this.account(), sort: this.order(), ...periodRange(this.period()) }),
    fetch: (params, cursor) => this.api.get(apiUrl('accounting', 'entries'), entriesResponseSchema, { ...params, cursor }).pipe(tap(({ total, counts }) => this.summary.set({ total, counts }))),
  });
  protected readonly tabs = computed<Tab[]>(() => [
    { id: 'all', labelKey: 'accounting.entries.tabs.all' },
    { id: 'drafts', labelKey: 'accounting.entries.tabs.drafts', count: this.summary()?.counts.drafts },
    { id: 'without-receipt', labelKey: 'accounting.entries.tabs.withoutReceipt', count: this.summary()?.counts.withoutReceipt },
  ]);
  protected readonly emptyKey = computed(() => (this.filtered() || this.view() !== 'all' ? 'accounting.entries.noMatch' : 'accounting.entries.empty'));


  protected setQuery(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected reset(): void {
    this.search.set('');
    this.setQuery({ account: null, period: null });
  }
}
