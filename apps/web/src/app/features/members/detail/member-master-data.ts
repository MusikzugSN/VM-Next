import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { apiUrl, memberMasterDataResponseSchema, type MemberMasterDataResponse } from '@vm-web/shared';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { draftErrors, draftOf, emptyDraft, fieldsOf, type MemberDraft } from '../ui/member-draft';
import { MemberFields } from '../ui/member-fields';
import { MemberCustomFields } from '../ui/member-custom-fields';
import { customInputOf, customValuesOf, type CustomFieldInput } from '../ui/custom-field-input';
import { EmergencyContactsCard } from './emergency-contacts-card';
import { GuardiansCard } from './guardians-card';
import { RequiredHint } from '../../../shared/ui/required-hint';

interface MasterDataDraft {
  fields: MemberDraft;
  custom: CustomFieldInput;
}

@Component({
  selector: 'vm-member-master-data',
  imports: [AutoSaveForm, SaveState, RequiredHint, SectionProblem, MemberFields, MemberCustomFields, GuardiansCard, EmergencyContactsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './member-master-data.html',
})
export class MemberMasterData {
  private readonly api = inject(ApiClient);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);
  readonly markMissing = input(true);
  readonly changed = output<void>();

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'masterData', { memberId: params }), memberMasterDataResponseSchema),
  });
  protected readonly data = signal<MemberMasterDataResponse | null>(null);
  protected readonly form = autoSave({
    initial: { fields: emptyDraft(), custom: {} } as MasterDataDraft,
    body: ({ fields, custom }) => {
      const { values, errors } = customValuesOf(this.definitions(), custom);
      const invalid = Object.keys({ ...draftErrors(fields, ''), ...errors }).length > 0;
      return invalid ? null : { ...fieldsOf(fields), customFields: values };
    },
    save: (body) => this.api.post(apiUrl('members', 'updateMasterData', { memberId: this.memberId() }), body, memberMasterDataResponseSchema),
    saved: (data) => {
      this.apply(data);
      this.changed.emit();
    },
  });
  protected readonly errors = computed<Record<string, string>>(() => {
    if (this.form.status() !== 'invalid') return {};
    const { fields, custom } = this.form.draft();
    return { ...this.form.fieldErrors(), ...draftErrors(fields, ''), ...customValuesOf(this.definitions(), custom).errors };
  });

  constructor() {
    effect(() => {
      if (this.resource.hasValue()) {
        const value = this.resource.value();
        untracked(() => this.apply(value));
      }
    });
  }

  protected apply(data: MemberMasterDataResponse): void {
    this.data.set(data);
    this.form.load({ fields: draftOf(data), custom: customInputOf(data.customFieldDefinitions, data.customFields) });
  }

  protected setFields(fields: MemberDraft): void {
    this.form.update((draft) => ({ ...draft, fields }));
  }

  protected setCustom(custom: CustomFieldInput): void {
    this.form.update((draft) => ({ ...draft, custom }));
  }

  private definitions(): MemberMasterDataResponse['customFieldDefinitions'] {
    return this.data()?.customFieldDefinitions ?? [];
  }
}
