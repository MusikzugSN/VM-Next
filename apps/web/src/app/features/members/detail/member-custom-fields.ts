import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, memberCustomFieldsResponseSchema, type MemberCustomFieldsResponse } from '@vm-web/shared';
import { VmButton, VmCard } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { FieldValue } from '../../library/ui/field-value';
import { rawFromValues, valuesFromRaw, type CustomFieldRaw } from '../ui/custom-field-draft';
import { CustomFieldInputs } from '../ui/custom-field-inputs';

@Component({
  selector: 'vm-member-custom-fields',
  imports: [TranslocoPipe, VmButton, VmCard, FormDialog, FieldValue, CustomFieldInputs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './member-custom-fields.html',
})
export class MemberCustomFields {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input.required<string>();

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'customFields', { memberId: params }), memberCustomFieldsResponseSchema),
  });
  private readonly saved = signal<MemberCustomFieldsResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly raw = signal<CustomFieldRaw>({});
  protected readonly errors = signal<Record<string, string>>({});

  protected edit(): void {
    const d = this.data();
    if (!d) return;
    this.raw.set(rawFromValues(d.fields, d.values));
    this.errors.set({});
    this.open.set(true);
  }

  protected save(): void {
    const d = this.data();
    if (!d || this.busy()) return;
    const { values, errors } = valuesFromRaw(d.fields, this.raw());
    this.errors.set(errors);
    if (Object.keys(errors).length) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'saveCustomFields', { memberId: this.memberId() }), { values }, memberCustomFieldsResponseSchema), {
        success: { key: 'members.customFields.saved' },
        onProblem: (problem) => {
          if (!isApiProblem(problem) || problem.code !== 'validation-failed') return false;
          this.errors.set(problem.fieldErrors('/body/values'));
          return true;
        },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }
}
