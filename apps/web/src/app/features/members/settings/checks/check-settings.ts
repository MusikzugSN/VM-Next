import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, checkSettingsSchema } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { MemberTasksCountStore } from '../../../../core/members/member-tasks-count.store';
import { SectionProblem } from '../../../../shared/ui/section-problem';
import { dayMonthInput, parseDayMonth } from '../rules/rule-input';
import { FormProblems } from '../../../../shared/ui/form-problems';

@Component({
  selector: 'vm-check-settings',
  imports: [FormProblems, TranslocoPipe, VmButton, VmCard, VmField, VmFieldLabel, VmInput, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './check-settings.html',
})
export class CheckSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(MemberTasksCountStore);

  readonly readonly = input(false);

  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'checkSettings'), checkSettingsSchema) });
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  private readonly parsed = computed(() => parseDayMonth(this.text()));
  protected readonly valid = computed(() => {
    const parsed = this.parsed();
    return parsed.ok && parsed.value !== null;
  });

  constructor() {
    effect(() => {
      if (!this.resource.hasValue()) return;
      const value = this.resource.value();
      untracked(() => this.text.set(dayMonthInput(value.yearEndCheckFrom)));
    });
  }

  protected async save(): Promise<void> {
    const parsed = this.parsed();
    if (!parsed.ok || !parsed.value || this.busy()) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveCheckSettings'), { yearEndCheckFrom: parsed.value }, checkSettingsSchema), {
      busy: this.busy,
      success: { key: 'members.checkSettings.saved' },
    });
    if (done) this.counts.refresh();
  }
}
