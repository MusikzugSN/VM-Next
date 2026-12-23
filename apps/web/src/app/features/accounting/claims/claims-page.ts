import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, CLAIM_VIEWS, claimsResponseSchema, type ClaimsResponse, type ClaimView } from '@vm-web/shared';
import { tap } from 'rxjs';

import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { ListState } from '../../../shared/ui/list-state';
import { TabNav, type Tab } from '../../../shared/ui/tab-nav';
import { ClaimList } from './claim-list';

@Component({
  selector: 'vm-claims-page',
  imports: [TranslocoPipe, ListState, TabNav, ClaimList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './claims-page.html',
})
export class ClaimsPage {
  private readonly api = inject(ApiClient);

  readonly tab = input<string>();

  protected readonly routes = APP_ROUTES.accounting;
  protected readonly view = computed<ClaimView>(() => CLAIM_VIEWS.find((view) => view === this.tab()) ?? 'open');
  private readonly counts = signal<ClaimsResponse['counts'] | null>(null);
  protected readonly tabs = computed<Tab[]>(() =>
    CLAIM_VIEWS.map((view) => ({ id: view, labelKey: `accounting.claims.views.${view}`, count: view === 'all' ? null : (this.counts()?.[view] ?? null) })),
  );
  protected readonly list = cursorList({
    params: () => this.view(),
    fetch: (view, cursor) => this.api.get(apiUrl('accounting', 'claims'), claimsResponseSchema, { view, cursor }).pipe(tap(({ counts }) => this.counts.set(counts))),
  });
}
