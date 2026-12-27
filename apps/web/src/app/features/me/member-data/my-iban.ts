import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, type SetMyIbanBody } from '@vm-web/shared';
import { VmCard, VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';
import { ibanFits, ibanText } from '../../accounting/claims/claim-draft';

@Component({
  selector: 'vm-my-iban',
  imports: [TranslocoPipe, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, AutoSaveForm, SaveState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './my-iban.html',
})
export class MyIban {
  private readonly api = inject(ApiClient);

  readonly iban = input.required<string | null>();

  protected readonly form = autoSave({
    initial: '',
    body: (draft): SetMyIbanBody | null => {
      if (!draft.trim()) return { iban: null };
      return ibanFits(draft) ? { iban: ibanText(draft) } : null;
    },
    save: (body) => this.api.postVoid(apiUrl('me', 'setIban'), body),
  });
  protected readonly invalid = computed(() => this.form.status() === 'invalid');

  constructor() {
    effect(() => {
      const iban = ibanText(this.iban() ?? '');
      untracked(() => this.form.load(iban));
    });
  }
}
