import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEyeOff, lucidePencil } from '@ng-icons/lucide';
import { apiUrl, QUALIFICATION_LIMITS, qualificationTypesResponseSchema, SHORT_NAME_MAX, type QualificationType, type QualificationTypesResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmIconButton, VmInput, VmTable } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { PluralPipe } from '../../../../core/i18n/plural.pipe';
import { FormDialog, runDialogSave } from '../../../../shared/ui/form-dialog';
import { PageProblem } from '../../../../shared/ui/page-problem';

@Component({
  selector: 'vm-qualification-types-settings',
  imports: [TranslocoPipe, PluralPipe, NgIcon, VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmIconButton, VmInput, VmTable, FormDialog, PageProblem],
  viewProviders: [provideIcons({ lucidePencil, lucideEyeOff })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './qualification-types-settings.html',
})
export class QualificationTypesSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  readonly readonly = input(false);

  protected readonly limits = { name: SHORT_NAME_MAX, category: QUALIFICATION_LIMITS.category, months: QUALIFICATION_LIMITS.months };
  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'qualificationTypes'), qualificationTypesResponseSchema) });
  private readonly saved = signal<QualificationTypesResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));
  protected readonly groups = computed(() => {
    const groups = new Map<string, QualificationType[]>();
    for (const type of this.data()?.items ?? []) groups.set(type.category, [...(groups.get(type.category) ?? []), type]);
    return [...groups.entries()].map(([category, items]) => ({ category, items }));
  });
  protected readonly categories = computed(() => this.groups().map((g) => g.category));

  protected readonly open = signal(false);
  protected readonly editing = signal<QualificationType | null>(null);
  protected readonly busy = signal(false);
  protected readonly name = signal('');
  protected readonly category = signal('');
  protected readonly expires = signal(false);
  protected readonly validityMonths = signal('');
  protected readonly reminderMonths = signal('');
  protected readonly valid = computed(() => !!this.name().trim() && !!this.category().trim() && (!this.expires() || Number(this.validityMonths()) >= 1));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const t = this.editing();
        this.name.set(t?.name ?? '');
        this.category.set(t?.category ?? '');
        this.expires.set(t?.expires ?? false);
        this.validityMonths.set(t?.validityMonths ? String(t.validityMonths) : '');
        this.reminderMonths.set(t?.reminderMonths ? String(t.reminderMonths) : '');
      });
    });
  }

  protected edit(type: QualificationType | null): void {
    this.editing.set(type);
    this.open.set(true);
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const months = (text: string) => (text.trim() && Number(text) >= 1 ? Math.round(Number(text)) : null);
    const body = {
      id: this.editing()?.id ?? null,
      name: this.name().trim(),
      category: this.category().trim(),
      expires: this.expires(),
      validityMonths: this.expires() ? months(this.validityMonths()) : null,
      reminderMonths: this.expires() ? months(this.reminderMonths()) : null,
    };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveQualificationType'), body, qualificationTypesResponseSchema), {
        success: { key: 'members.qualificationTypes.saved' },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }

  protected async applyTemplate(): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'applyQualificationTemplate'), {}, qualificationTypesResponseSchema), {
      busy: this.busy,
      success: { key: 'members.qualificationTypes.templateDone' },
    });
    if (done) this.saved.set(done.value);
  }

  protected async archive(type: QualificationType): Promise<void> {
    if (!(await this.confirm.confirm('members.qualificationTypes.archiveTitle', 'members.qualificationTypes.archiveText', { name: type.name }, 'members.qualificationTypes.archiveOk'))) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'archiveQualificationType', { typeId: type.id }), {}, qualificationTypesResponseSchema));
    if (done) this.saved.set(done.value);
  }
}
