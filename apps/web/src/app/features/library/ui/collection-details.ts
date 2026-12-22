import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { SHORT_NAME_MAX } from '@vm-web/shared';
import { VmCard, VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';
import type { Observable } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { RequiredHint } from '../../../shared/ui/required-hint';
import { SaveState } from '../../../shared/ui/save-state';
import { ToggleField } from '../../../shared/ui/toggle-field';

export interface CollectionDetailsValue {
  name: string;
  date?: string;
  showInMyArea: boolean;
  ensemble: { name: string };
}

export interface CollectionDetailsBody {
  name: string;
  date: string;
}

@Component({
  selector: 'vm-collection-details',
  imports: [TranslocoPipe, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, AutoSaveForm, RequiredHint, SaveState, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './collection-details.html',
})
export class CollectionDetails {
  private readonly actions = inject(ActionRunner);

  readonly headingKey = input.required<string>();
  readonly value = input.required<CollectionDetailsValue>();
  readonly canEdit = input(false);
  readonly save = input.required<(body: CollectionDetailsBody) => Observable<unknown>>();
  readonly show = input.required<(showInMyArea: boolean) => Observable<unknown>>();
  readonly changed = output<void>();

  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly withDate = computed(() => this.value().date !== undefined);
  protected readonly form = autoSave({
    initial: { name: '', date: '' },
    body: ({ name, date }: CollectionDetailsBody) => (name.trim() && (date || !this.withDate()) ? { name: name.trim(), date } : null),
    save: (body) => this.save()(body),
    saved: () => this.changed.emit(),
  });
  protected readonly errors = computed<Record<string, string>>(() => {
    if (this.form.status() !== 'invalid') return {};
    const { name, date } = this.form.draft();
    const missing = { ...(name.trim() ? {} : { name: 'required' }), ...(this.withDate() && !date ? { date: 'required' } : {}) };
    return { ...this.form.fieldErrors(), ...missing };
  });

  constructor() {
    effect(() => {
      const { name, date = '' } = this.value();
      untracked(() => this.form.load({ name, date }));
    });
  }

  protected async setVisibility(showInMyArea: boolean): Promise<void> {
    if (await this.actions.runOnce(() => this.show()(showInMyArea))) this.changed.emit();
  }
}
