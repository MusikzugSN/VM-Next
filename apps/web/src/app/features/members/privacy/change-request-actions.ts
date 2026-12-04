import { inject, Injectable } from '@angular/core';
import { apiUrl, changeRequestSchema, type ChangeRequest } from '@vm-web/shared';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';

@Injectable({ providedIn: 'root' })
export class ChangeRequestActions {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  async apply(request: ChangeRequest): Promise<ChangeRequest | null> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('requests', 'applyChange', { requestId: request.id }), {}, changeRequestSchema), {
      success: { key: request.validFrom > new Date().toISOString().slice(0, 10) ? 'members.changes.scheduled' : 'members.changes.applied' },
    });
    return done?.value ?? null;
  }

  async reject(request: ChangeRequest, reason: string): Promise<ChangeRequest | null> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('requests', 'rejectChange', { requestId: request.id }), { reason }, changeRequestSchema), {
      success: { key: 'members.changes.rejected' },
    });
    return done?.value ?? null;
  }
}
