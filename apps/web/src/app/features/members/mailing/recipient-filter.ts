import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { RECIPIENT_TARGETS, STATUTE_LIMITS, type MailingFilterOptionsResponse, type RecipientFilter } from '@vm-web/shared';
import { VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

type ListKey = 'ensembleIds' | 'statusKeys' | 'modelKeys';

@Component({
  selector: 'vm-recipient-filter',
  imports: [TranslocoPipe, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recipient-filter.html',
})
export class RecipientFilterForm {
  readonly options = input.required<MailingFilterOptionsResponse>();
  readonly filter = model.required<RecipientFilter>();

  protected readonly targets = RECIPIENT_TARGETS;
  protected readonly maxAge = STATUTE_LIMITS.age;

  protected toggle(key: ListKey, value: string, on: boolean): void {
    const rest = this.filter()[key].filter((v) => v !== value);
    this.filter.update((f) => ({ ...f, [key]: on ? [...rest, value] : rest }));
  }

  protected setAge(key: 'minAge' | 'maxAge', text: string): void {
    const value = text.trim() === '' ? null : Math.min(this.maxAge, Math.max(0, Math.trunc(Number(text))));
    this.filter.update((f) => ({ ...f, [key]: Number.isFinite(value) ? value : null }));
  }

  protected patch(patch: Partial<RecipientFilter>): void {
    this.filter.update((f) => ({ ...f, ...patch }));
  }
}
