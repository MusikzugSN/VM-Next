import { SCORE_TITLE_MAX } from '@vm-web/shared';
import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideSettings2 } from '@ng-icons/lucide';
import { apiUrl, createdResponseSchema, type FieldDefinition } from '@vm-web/shared';

import { VmButton, VmCard, VmCheckbox, VmDialogImports, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { LibraryOptions } from '../library-options';
import { FieldDialog, type FieldDialogValue } from '../ui/field-dialog';
import { ScoreFields } from '../ui/score-fields';
import type { ScoreFormErrors, ScoreFormInput } from './score-form-model';
import { RequiredHint } from '../../../shared/ui/required-hint';

@Component({
  selector: 'vm-score-form',
  imports: [RequiredHint, VmCheckbox, VmCard, VmField, VmFieldLabel, VmFieldError, NgIcon, TranslocoPipe, VmButton, VmInput, VmSelect, VmDialogImports, FieldDialog, ScoreFields],
  viewProviders: [provideIcons({ lucidePlus, lucideSettings2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  templateUrl: './score-form.html',
})
export class ScoreForm {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  protected readonly options = inject(LibraryOptions);
  protected readonly titleMax = SCORE_TITLE_MAX;

  readonly value = model.required<ScoreFormInput>();
  readonly errors = input<ScoreFormErrors>({});
  readonly readonly = input(false);

  protected readonly fixed = [
    { key: 'composer', labelKey: 'library.fields.composer' },
    { key: 'arranger', labelKey: 'library.fields.arranger' },
    { key: 'publisher', labelKey: 'library.fields.publisher' },
    { key: 'publisherNumber', labelKey: 'library.fields.publisherNumber' },
  ] as const;

  protected readonly addingField = signal(false);
  protected readonly managingFields = signal(false);

  protected set<K extends keyof ScoreFormInput>(key: K, value: ScoreFormInput[K]): void {
    this.value.update((current) => ({ ...current, [key]: value }));
  }

  protected setCustom(field: FieldDefinition, value: string | string[] | boolean): void {
    this.value.update((current) => ({ ...current, custom: { ...current.custom, [field.id]: value } }));
  }

  protected custom(field: FieldDefinition): string | string[] | boolean | undefined {
    return this.value().custom[field.id];
  }

  protected toggleTag(id: string, checked: boolean): void {
    const ids = this.value().tagIds;
    this.set('tagIds', checked ? [...ids, id] : ids.filter((x) => x !== id));
  }

  protected toggleOption(field: FieldDefinition, id: string, checked: boolean): void {
    const current = this.custom(field);
    const ids = Array.isArray(current) ? current : [];
    this.setCustom(field, checked ? [...ids, id] : ids.filter((x) => x !== id));
  }

  protected hasOption(field: FieldDefinition, id: string): boolean {
    const current = this.custom(field);
    return Array.isArray(current) && current.includes(id);
  }

  protected error(key: string): string | null {
    return this.errors()[key] ?? null;
  }

  protected readonly createField = async (value: FieldDialogValue): Promise<boolean> => {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('scores', 'createField'), value, createdResponseSchema), {
      success: { key: 'library.form.fieldCreated', params: { name: value.name } },
    });
    if (done) this.options.reloadFields();
    return !!done;
  };
}
