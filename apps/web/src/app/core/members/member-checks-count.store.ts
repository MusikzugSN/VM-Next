import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { apiUrl, memberNavCountsResponseSchema } from '@vm-web/shared';

import { ApiClient } from '../api/api-client';
import { SessionStore } from '../auth/session.store';
import { selectOr } from '../util/resource-value';

@Injectable({ providedIn: 'root' })
export class MemberChecksCountStore {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  private readonly resource = rxResource({
    params: () => (this.session.can('member.write') ? true : undefined),
    stream: () => this.api.get(apiUrl('members', 'navCounts'), memberNavCountsResponseSchema),
  });

  readonly open = computed(() => selectOr(this.resource, (v) => v.checks ?? 0, 0));

  refresh(): void {
    this.resource.reload();
  }
}
