import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, JOIN_FIELD_MODES, JOIN_FIELDS, JOIN_LIMITS, joinSettingsResponseSchema, type JoinField, type JoinFieldMode, type JoinSettings } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect, VmTable } from '@vm-web/ui';

import { ActionRunner } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { SectionProblem } from '../../../../shared/ui/section-problem';

@Component({
  selector: 'vm-join-settings',
  imports: [TranslocoPipe, DecimalPipe, VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './join-settings.html',
})
export class JoinSettingsComponent {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly readonly = input(false);

  protected readonly fields = JOIN_FIELDS;
  protected readonly modes = JOIN_FIELD_MODES;
  protected readonly limits = JOIN_LIMITS.confirmDays;
  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'joinSettings'), joinSettingsResponseSchema) });
  protected readonly draft = signal<JoinSettings | null>(null);
  protected readonly busy = signal(false);
  protected readonly view = computed(() => (this.resource.hasValue() ? this.resource.value() : null));

  constructor() {
    effect(() => {
      const view = this.view();
      if (view) this.draft.set(structuredClone(view.settings));
    });
  }

  protected update(change: Partial<JoinSettings>): void {
    this.draft.update((d) => (d ? { ...d, ...change } : d));
  }

  protected setField(field: JoinField, mode: JoinFieldMode): void {
    this.draft.update((d) => (d ? { ...d, fields: { ...d.fields, [field]: mode } } : d));
  }

  protected toggle(list: 'modelKeys' | 'consentTypeIds', value: string, on: boolean): void {
    this.draft.update((d) => (d ? { ...d, [list]: on ? [...d[list], value] : d[list].filter((v) => v !== value) } : d));
  }

  protected async save(enabled?: boolean): Promise<void> {
    const draft = this.draft();
    if (!draft || this.busy()) return;
    const body = enabled === undefined ? draft : { ...draft, enabled };
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveJoinSettings'), body, joinSettingsResponseSchema), {
      busy: this.busy,
      success: { key: enabled === undefined ? 'members.joinSettings.saved' : enabled ? 'members.joinSettings.switchedOn' : 'members.joinSettings.switchedOff' },
    });
    if (done) this.resource.set(done.value);
  }
}
