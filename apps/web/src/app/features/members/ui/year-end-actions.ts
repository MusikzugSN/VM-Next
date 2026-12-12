import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, yearEndResponseSchema, type YearEndAction, type YearEndCase, type YearEndResponse } from '@vm-web/shared';
import { VmButton } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { MemberChecksCountStore } from '../../../core/members/member-checks-count.store';

@Component({
  selector: 'vm-year-end-actions',
  imports: [TranslocoPipe, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap gap-2' },
  templateUrl: './year-end-actions.html',
})
export class YearEndActions {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(MemberChecksCountStore);

  readonly item = input.required<YearEndCase>();
  readonly resolved = output<YearEndResponse>();

  protected readonly busy = signal<YearEndAction | null>(null);

  protected async run(action: YearEndAction): Promise<void> {
    if (this.busy()) return;
    this.busy.set(action);
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('checks', 'resolveYearEnd', { caseId: this.item().id }), { action }, yearEndResponseSchema),
      { success: { key: 'members.checks.yearEnd.done' } },
    );
    this.busy.set(null);
    if (!done) return;
    this.counts.refresh();
    this.resolved.emit(done.value);
  }
}
