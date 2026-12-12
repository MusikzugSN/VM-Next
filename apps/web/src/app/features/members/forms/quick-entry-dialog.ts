import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CONSENT_LIMITS, formLookupResponseSchema, invalidateFormResponseSchema, normalizeFormCode, type FormLookupResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

type Choice = 'yes' | 'no' | null;

@Component({
  selector: 'vm-quick-entry-dialog',
  imports: [TranslocoPipe, DatePipe, VmBadge, VmButton, VmField, VmFieldLabel, VmInput, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quick-entry-dialog.html',
})
export class QuickEntryDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  readonly open = model(false);
  readonly code = input<string | null>(null);
  readonly saved = output<{ next: boolean }>();
  readonly reissued = output<string>();

  protected readonly choiceValues: readonly Choice[] = ['yes', 'no', null];
  protected readonly maxGuardian = CONSENT_LIMITS.grantedBy;
  protected readonly form = signal<FormLookupResponse | null>(null);
  protected readonly choices = signal<Record<string, Choice>>({});
  protected readonly receivedOn = signal('');
  protected readonly grantedBy = signal('');
  protected readonly busy = signal(false);
  protected readonly anyDecision = computed(() => Object.values(this.choices()).some((c) => c !== null));
  protected readonly valid = computed(() => {
    const form = this.form();
    return !!form && form.state === 'open' && !!this.receivedOn() && (!form.member.needsGuardian || !this.anyDecision() || !!this.grantedBy().trim());
  });

  constructor() {
    effect(() => {
      const code = this.code();
      if (!this.open() || !code) return;
      untracked(() => void this.load(code));
    });
  }

  protected setChoice(typeId: string, choice: Choice): void {
    this.choices.update((c) => ({ ...c, [typeId]: choice }));
  }

  protected submit(next: boolean): void {
    const form = this.form();
    if (!form || !this.valid() || this.busy()) return;
    const body = {
      decisions: form.types.map((t) => ({ consentTypeId: t.id, decision: this.choices()[t.id] ?? null })),
      receivedOn: this.receivedOn(),
      grantedBy: form.member.needsGuardian && this.anyDecision() ? this.grantedBy().trim() : null,
    };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('forms', 'recordPaper', { code: form.code }), body, formLookupResponseSchema), {
        success: { key: 'members.forms.entry.saved', params: { name: form.member.name } },
      });
      if (done) this.saved.emit({ next });
      return !!done;
    });
  }

  protected async invalidate(): Promise<void> {
    const form = this.form();
    if (!form) return;
    if (!(await this.confirm.confirm('members.forms.entry.invalidateTitle', 'members.forms.entry.invalidateText', { name: form.member.name }, 'members.forms.entry.invalidate'))) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('forms', 'invalidate', { code: form.code }), { reissue: true }, invalidateFormResponseSchema), {
      success: { key: 'members.forms.entry.reissued' },
    });
    if (!done) return;
    this.open.set(false);
    if (done.value.batchId) this.reissued.emit(done.value.batchId);
  }

  private async load(raw: string): Promise<void> {
    const code = normalizeFormCode(raw) ?? raw;
    this.form.set(null);
    const done = await this.actions.run(() => firstValueFrom(this.api.get(apiUrl('forms', 'lookup'), formLookupResponseSchema, { code })));
    if (!done) {
      this.open.set(false);
      return;
    }
    this.form.set(done.value);
    this.choices.set(Object.fromEntries(done.value.types.map((t) => [t.id, null])));
    this.receivedOn.set(done.value.today);
    this.grantedBy.set(done.value.guardians[0] ?? '');
  }
}
