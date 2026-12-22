import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, statusHistoryResponseSchema, type StatusHistoryResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';

@Component({
  selector: 'vm-status-history',
  imports: [TranslocoPipe, DatePipe, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './status-history.html',
})
export class StatusHistory {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);
  readonly version = input(0);
  readonly changed = output<void>();

  protected readonly resource = rxResource({
    params: () => ({ memberId: this.memberId(), version: this.version() }),
    stream: ({ params }) => this.api.get(apiUrl('members', 'statusHistory', { memberId: params.memberId }), statusHistoryResponseSchema),
  });
  private readonly saved = signal<{ version: number; value: StatusHistoryResponse } | null>(null);
  protected readonly data = computed(() => {
    const saved = this.saved();
    if (saved && saved.version === this.version()) return saved.value;
    return this.resource.hasValue() ? this.resource.value() : null;
  });

  protected readonly open = signal(false);
  protected readonly statusKey = signal('');
  protected readonly validFrom = signal('');
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => !!this.statusKey() && !!this.validFrom() && this.validFrom() >= (this.data()?.minValidFrom ?? ''));

  protected start(): void {
    const data = this.data();
    if (!data) return;
    this.statusKey.set('');
    this.validFrom.set(data.minValidFrom);
    this.open.set(true);
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { statusKey: this.statusKey(), validFrom: this.validFrom() };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'changeStatus', { memberId: this.memberId() }), body, statusHistoryResponseSchema), {
        success: { key: 'members.status.changed' },
      });
      if (done) {
        this.saved.set({ version: this.version(), value: done.value });
        this.changed.emit();
      }
      return !!done;
    });
  }
}
