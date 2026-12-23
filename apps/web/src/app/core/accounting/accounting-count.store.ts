import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { accountingNavCountsResponseSchema, apiUrl } from '@vm-web/shared';

import { ApiClient } from '../api/api-client';
import { SessionStore } from '../auth/session.store';
import { selectOr } from '../util/resource-value';

@Injectable({ providedIn: 'root' })
export class AccountingCountStore {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  private readonly resource = rxResource({
    params: () => (this.session.isMember() ? true : undefined),
    stream: () => this.api.get(apiUrl('accounting', 'navCounts'), accountingNavCountsResponseSchema),
  });

  readonly drafts = computed(() => selectOr(this.resource, (v) => v.drafts, 0));
  readonly openReceipts = computed(() => selectOr(this.resource, (v) => v.openReceipts, 0));

  readonly openClaims = computed(() => selectOr(this.resource, (v) => v.openClaims, 0));
  readonly canClaim = computed(() => selectOr(this.resource, (v) => v.canClaim, false));

  refresh(): void {
    this.resource.reload();
  }
}
