import { computed, inject, type Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { accountingOptionsResponseSchema, apiUrl } from '@vm-web/shared';

import { ApiClient } from '../../../core/api/api-client';

export function accountingOptions(needed: Signal<boolean> = computed(() => true)) {
  const api = inject(ApiClient);
  return rxResource({
    params: () => (needed() ? true : undefined),
    stream: () => api.get(apiUrl('accounting', 'options'), accountingOptionsResponseSchema),
  });
}
