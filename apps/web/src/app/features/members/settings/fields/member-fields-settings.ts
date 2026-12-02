import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowDown, lucideArrowUp, lucidePencil, lucidePlus, lucideTrash2 } from '@ng-icons/lucide';
import { apiUrl, memberFieldsResponseSchema, type MemberField, type MemberFieldsResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { moveItem } from '../../../../core/util/move-item';
import { PageProblem } from '../../../../shared/ui/page-problem';
import { FieldDialog, type FieldDialogValue } from '../../../library/ui/field-dialog';

@Component({
  selector: 'vm-member-fields-settings',
  imports: [TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, PageProblem, FieldDialog],
  viewProviders: [provideIcons({ lucideArrowUp, lucideArrowDown, lucidePencil, lucidePlus, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './member-fields-settings.html',
})
export class MemberFieldsSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'fields'), memberFieldsResponseSchema) });
  private readonly saved = signal<MemberFieldsResponse | null>(null);
  protected readonly items = computed(() => (this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null))?.items ?? []);
  protected readonly dialogOpen = signal(false);
  protected readonly editing = signal<MemberField | null>(null);

  protected openDialog(field: MemberField | null): void {
    this.editing.set(field);
    this.dialogOpen.set(true);
  }

  protected readonly save = async (value: FieldDialogValue): Promise<boolean> => {
    const field = this.editing();
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('memberSettings', 'saveField'), { id: field?.id ?? null, name: value.name, type: field?.type ?? value.type, required: value.required, purpose: value.purpose ?? '', options: value.options }, memberFieldsResponseSchema),
      { success: { key: 'members.fieldSettings.saved', params: { name: value.name } } },
    );
    if (done) this.saved.set(done.value);
    return !!done;
  };

  protected async move(index: number, delta: -1 | 1): Promise<void> {
    const current = this.items().map((f) => f.id);
    const target = index + delta;
    if (target < 0 || target >= current.length) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'reorderFields'), { fieldIds: moveItem(current, index, delta) }, memberFieldsResponseSchema));
    if (done) this.saved.set(done.value);
  }

  protected async remove(field: MemberField): Promise<void> {
    const done = await this.confirm.confirmedDelete('members.fieldSettings.deleteTitle', 'members.fieldSettings.deleteText', { name: field.name }, () =>
      this.api.post(apiUrl('memberSettings', 'deleteField', { fieldId: field.id }), {}, memberFieldsResponseSchema),
    );
    if (done) this.saved.set(done.value);
  }
}
