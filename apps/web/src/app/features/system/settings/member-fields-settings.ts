import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowDown, lucideArrowUp, lucidePencil, lucidePlus, lucideTrash2 } from '@ng-icons/lucide';
import { apiUrl, createdResponseSchema, memberFieldsResponseSchema, type MemberFieldsResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmIconButton } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { moveItem } from '../../../core/util/move-item';
import { selectOr } from '../../../core/util/resource-value';
import { PageProblem } from '../../../shared/ui/page-problem';
import { FieldDialog, type FieldDialogValue } from '../../library/ui/field-dialog';

type MemberFieldItem = MemberFieldsResponse['items'][number];

@Component({
  selector: 'vm-member-fields-settings',
  imports: [VmCard, NgIcon, TranslocoPipe, VmButton, VmIconButton, PageProblem, FieldDialog],
  viewProviders: [provideIcons({ lucideArrowUp, lucideArrowDown, lucidePencil, lucidePlus, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './member-fields-settings.html',
})
export class MemberFieldsSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  protected readonly fields = rxResource({
    stream: () => this.api.get(apiUrl('memberSettings', 'memberFields'), memberFieldsResponseSchema),
  });
  protected readonly items = computed(() => selectOr(this.fields, (v) => v.items, []));
  protected readonly dialogOpen = signal(false);
  protected readonly editing = signal<MemberFieldItem | null>(null);

  protected optionLabels(field: MemberFieldItem): string {
    return field.options.map((o) => o.label).join(', ');
  }

  protected openDialog(field: MemberFieldItem | null): void {
    this.editing.set(field);
    this.dialogOpen.set(true);
  }

  protected readonly save = async (value: FieldDialogValue): Promise<boolean> => {
    const field = this.editing();
    const purpose = value.purpose ?? '';
    const done = field
      ? await this.actions.runOnce(() => this.api.postVoid(apiUrl('memberSettings', 'updateMemberField', { fieldId: field.id }), { name: value.name, required: value.required, purpose, options: value.options }), {
          success: { key: 'system.settings.memberFields.saved', params: { name: value.name } },
        })
      : await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'createMemberField'), { ...value, purpose }, createdResponseSchema), {
          success: { key: 'system.settings.memberFields.created', params: { name: value.name } },
        });
    if (done) this.fields.reload();
    return !!done;
  };

  protected async move(index: number, delta: -1 | 1): Promise<void> {
    const current = this.items().map((f) => f.id);
    const target = index + delta;
    if (target < 0 || target >= current.length) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('memberSettings', 'reorderMemberFields'), { fieldIds: moveItem(current, index, delta) }));
    if (done) this.fields.reload();
  }

  protected async remove(field: MemberFieldItem): Promise<void> {
    const done = await this.confirm.confirmedDelete(
      'system.settings.memberFields.deleteTitle',
      field.valueCount ? 'system.settings.memberFields.deleteTextValues' : 'system.settings.memberFields.deleteText',
      { name: field.name, count: field.valueCount },
      () => this.api.postVoid(apiUrl('memberSettings', 'deleteMemberField', { fieldId: field.id })),
      { success: { key: 'system.settings.memberFields.deleted', params: { name: field.name } } },
    );
    if (done) this.fields.reload();
  }
}
