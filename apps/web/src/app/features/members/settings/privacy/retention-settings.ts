import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, RETENTION_LIMITS, retentionSchema } from '@vm-web/shared';
import { VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { SectionProblem } from '../../../../shared/ui/section-problem';
import { FormProblems } from '../../../../shared/ui/form-problems';

@Component({
  selector: 'vm-retention-settings',
  imports: [FormProblems, TranslocoPipe, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './retention-settings.html',
})
export class RetentionSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly readonly = input(false);

  protected readonly limits = RETENTION_LIMITS;
  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'retention'), retentionSchema) });
  protected readonly archiveYears = signal(0);
  protected readonly auditMonths = signal(0);
  protected readonly keepOffices = signal(false);
  protected readonly importRollbackDays = signal(7);
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => retentionSchema.safeParse(this.body()).success);

  constructor() {
    effect(() => {
      if (!this.resource.hasValue()) return;
      const value = this.resource.value();
      this.archiveYears.set(value.archiveYears);
      this.auditMonths.set(value.auditMonths);
      this.keepOffices.set(value.keepOffices);
      this.importRollbackDays.set(value.importRollbackDays);
    });
  }

  protected async save(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveRetention'), this.body(), retentionSchema), {
      success: { key: 'members.retention.saved' },
      busy: this.busy,
    });
  }

  private body() {
    return { archiveYears: this.archiveYears(), auditMonths: this.auditMonths(), keepOffices: this.keepOffices(), importRollbackDays: this.importRollbackDays() };
  }
}
