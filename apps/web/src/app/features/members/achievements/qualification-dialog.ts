import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, addDays, addMonths, apiUrl, memberQualificationsResponseSchema, type MemberQualification, type MemberQualificationsResponse } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-qualification-dialog',
  imports: [RouterLink, TranslocoPipe, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './qualification-dialog.html',
})
export class QualificationDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);

  readonly open = model(false);
  readonly memberId = input.required<string>();
  readonly data = input.required<MemberQualificationsResponse>();
  readonly editing = input<MemberQualification | null>(null);
  readonly saved = output<MemberQualificationsResponse>();

  protected readonly settingsPath = APP_ROUTES.members.settings;
  protected readonly canOpenSettings = computed(() => this.session.can('member.settings-read'));
  protected readonly noTypes = computed(() => !this.editing() && this.data().types.length === 0);
  protected readonly typeId = signal('');
  protected readonly acquiredOn = signal('');
  protected readonly validUntil = signal('');
  protected readonly busy = signal(false);
  protected readonly type = computed(() => this.data().types.find((t) => t.id === this.typeId()) ?? null);
  protected readonly valid = computed(() => (!!this.editing() || !!this.type()) && !!this.acquiredOn() && (!this.validUntil() || this.validUntil() >= this.acquiredOn()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const editing = this.editing();
        this.typeId.set(editing?.type.id ?? '');
        this.acquiredOn.set(editing?.acquiredOn ?? this.data().today);
        this.validUntil.set(editing?.validUntil ?? '');
      });
    });
  }

  protected chooseType(id: string): void {
    this.typeId.set(id);
    this.suggest();
  }

  protected setAcquired(value: string): void {
    this.acquiredOn.set(value);
    this.suggest();
  }

  private suggest(): void {
    const type = this.type();
    if (this.editing() || !this.acquiredOn()) return;
    this.validUntil.set(type?.expires && type.validityMonths ? addDays(addMonths(this.acquiredOn(), type.validityMonths), -1) : '');
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const editing = this.editing();
    const dates = { acquiredOn: this.acquiredOn(), validUntil: this.validUntil() || null };
    const request = editing
      ? () => this.api.post(apiUrl('members', 'updateQualification', { memberId: this.memberId(), qualificationId: editing.id }), dates, memberQualificationsResponseSchema)
      : () => this.api.post(apiUrl('members', 'addQualification', { memberId: this.memberId() }), { ...dates, typeId: this.typeId() }, memberQualificationsResponseSchema);
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(request, { success: { key: 'members.qualifications.saved' } });
      if (done) this.saved.emit(done.value);
      return !!done;
    });
  }
}
