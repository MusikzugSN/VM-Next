import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideX } from '@ng-icons/lucide';
import { apiUrl, MEMBER_LIMITS, memberMasterDataResponseSchema, type EmergencyContact, type MemberMasterDataResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

interface ContactDraft {
  name: string;
  phone: string;
  relation: string;
}

const toDraft = (c: EmergencyContact): ContactDraft => ({ name: c.name, phone: c.phone, relation: c.relation ?? '' });

@Component({
  selector: 'vm-emergency-contacts-card',
  imports: [TranslocoPipe, NgIcon, VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput, FormDialog],
  viewProviders: [provideIcons({ lucidePlus, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './emergency-contacts-card.html',
})
export class EmergencyContactsCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input.required<string>();
  readonly contacts = input.required<readonly EmergencyContact[]>();
  readonly canWrite = input(false);
  readonly updated = output<MemberMasterDataResponse>();

  protected readonly limits = MEMBER_LIMITS;
  protected readonly open = signal(false);
  protected readonly drafts = signal<readonly ContactDraft[]>([]);
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => this.drafts().every((d) => d.name.trim() && d.phone.trim()));

  protected edit(): void {
    this.drafts.set(this.contacts().map(toDraft));
    if (this.drafts().length === 0) this.addRow();
    this.open.set(true);
  }

  protected addRow(): void {
    this.drafts.update((list) => [...list, { name: '', phone: '', relation: '' }]);
  }

  protected removeRow(index: number): void {
    this.drafts.update((list) => list.filter((_, i) => i !== index));
  }

  protected set(index: number, key: keyof ContactDraft, value: string): void {
    this.drafts.update((list) => list.map((d, i) => (i === index ? { ...d, [key]: value } : d)));
  }

  protected save(): void {
    if (!this.valid() || this.busy()) return;
    const items = this.drafts().map((d) => ({ name: d.name.trim(), phone: d.phone.trim(), relation: d.relation.trim() || null }));
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(
        () => this.api.post(apiUrl('members', 'updateEmergencyContacts', { memberId: this.memberId() }), { items }, memberMasterDataResponseSchema),
        { success: { key: 'members.emergency.saved' } },
      );
      if (done) this.updated.emit(done.value);
      return !!done;
    });
  }
}
