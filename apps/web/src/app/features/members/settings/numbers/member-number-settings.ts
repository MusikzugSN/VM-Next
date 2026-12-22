import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, formatMemberNumber, MEMBER_NUMBER_LIMITS, memberNumberSettingsResponseSchema, memberNumberSettingsSchema } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { SectionProblem } from '../../../../shared/ui/section-problem';
import { FormProblems } from '../../../../shared/ui/form-problems';

@Component({
  selector: 'vm-member-number-settings',
  imports: [FormProblems, TranslocoPipe, VmButton, VmCard, VmField, VmFieldLabel, VmInput, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-number-settings.html',
})
export class MemberNumberSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly readonly = input(false);

  protected readonly limits = MEMBER_NUMBER_LIMITS;
  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'memberNumber'), memberNumberSettingsResponseSchema) });
  protected readonly prefix = signal('');
  protected readonly digits = signal(4);
  protected readonly nextNumber = signal(1);
  protected readonly busy = signal(false);

  private readonly value = computed(() => ({ prefix: this.prefix(), digits: this.digits(), nextNumber: this.nextNumber() }));
  protected readonly valid = computed(() => memberNumberSettingsSchema.safeParse(this.value()).success);
  protected readonly example = computed(() => (this.valid() ? formatMemberNumber(this.value(), this.nextNumber()) : '–'));

  constructor() {
    effect(() => {
      if (!this.resource.hasValue()) return;
      const v = this.resource.value();
      untracked(() => {
        this.prefix.set(v.prefix);
        this.digits.set(v.digits);
        this.nextNumber.set(v.nextNumber);
      });
    });
  }

  protected async save(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveMemberNumber'), this.value(), memberNumberSettingsResponseSchema), {
      busy: this.busy,
      success: { key: 'members.numbers.saved' },
    });
  }
}
