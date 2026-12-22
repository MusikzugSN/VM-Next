import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CONSENT_EFFECTS, CONSENT_LIMITS, consentTypesResponseSchema, type ConsentTypeItem, type ConsentTypesResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmTextarea } from '@vm-web/ui';

import { ActionRunner } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../../shared/ui/section-problem';
import { NgIcon } from '@ng-icons/core';

type Effect = (typeof CONSENT_EFFECTS)[number];

@Component({
  selector: 'vm-consent-types-settings',
  imports: [NgIcon, TranslocoPipe, DatePipe, VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmTextarea, FormDialog, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './consent-types-settings.html',
})
export class ConsentTypesSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly readonly = input(false);

  protected readonly effects = CONSENT_EFFECTS;
  protected readonly maxText = CONSENT_LIMITS.text;
  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'consentTypes'), consentTypesResponseSchema) });
  private readonly saved = signal<ConsentTypesResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly busy = signal(false);
  protected readonly editOpen = signal(false);
  protected readonly selectedType = signal<ConsentTypeItem | null>(null);
  protected readonly name = signal('');
  protected readonly selected = signal<readonly Effect[]>([]);
  protected readonly archived = signal(false);
  protected readonly text = signal('');
  protected readonly editValid = computed(() => !!this.name().trim() && (!!this.selectedType() || !!this.text().trim()));

  protected readonly textOpen = signal(false);
  protected readonly textFor = signal<ConsentTypeItem | null>(null);
  protected readonly validFrom = signal('');
  protected readonly newText = signal('');
  protected readonly textValid = computed(() => !!this.validFrom() && !!this.newText().trim());

  protected edit(item: ConsentTypeItem | null): void {
    this.selectedType.set(item);
    this.name.set(item?.name ?? '');
    this.selected.set(item?.effects ?? []);
    this.archived.set(item?.archived ?? false);
    this.text.set('');
    this.editOpen.set(true);
  }

  protected toggle(effect: Effect, on: boolean): void {
    this.selected.update((list) => (on ? [...list, effect] : list.filter((e) => e !== effect)));
  }

  protected save(): void {
    if (!this.editValid() || this.busy()) return;
    const item = this.selectedType();
    const body = { id: item?.id ?? null, name: this.name().trim(), effects: this.selected(), archived: this.archived(), text: item ? null : this.text().trim() };
    void runDialogSave({ busy: this.busy, open: this.editOpen }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveConsentType'), body, consentTypesResponseSchema), {
        success: { key: 'members.consentTypes.saved' },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }

  protected startText(item: ConsentTypeItem): void {
    this.textFor.set(item);
    this.validFrom.set(this.data()?.today ?? '');
    this.newText.set(item.planned?.text ?? item.current?.text ?? '');
    this.textOpen.set(true);
  }

  protected saveText(): void {
    const item = this.textFor();
    if (!item || !this.textValid() || this.busy()) return;
    const body = { validFrom: this.validFrom(), text: this.newText().trim() };
    void runDialogSave({ busy: this.busy, open: this.textOpen }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'newConsentText', { typeId: item.id }), body, consentTypesResponseSchema), {
        success: { key: 'members.consentTypes.textSaved' },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }
}
