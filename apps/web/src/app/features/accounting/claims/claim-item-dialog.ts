import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { CLAIM_ITEM_TEXT_MAX, CLAIM_KM_MAX, CLAIM_REASON_MAX, type ClaimOptionsResponse } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput, VmTextarea } from '@vm-web/ui';

import { FormDialog } from '../../../shared/ui/form-dialog';
import { POSITIVE_AMOUNT_PATTERN } from '../ui/amount';
import { EuroPipe } from '../ui/euro.pipe';
import { isComplete, itemCents, type ClaimItemDraft } from './claim-draft';

@Component({
  selector: 'vm-claim-item-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, VmTextarea, FormDialog, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './claim-item-dialog.html',
})
export class ClaimItemDialog {
  readonly open = model(false);
  readonly item = input.required<ClaimItemDraft>();
  readonly isNew = input.required<boolean>();
  readonly options = input.required<ClaimOptionsResponse>();
  readonly saved = output<ClaimItemDraft>();

  protected readonly textMax = CLAIM_ITEM_TEXT_MAX;
  protected readonly kmMax = CLAIM_KM_MAX;
  protected readonly reasonMax = CLAIM_REASON_MAX;
  protected readonly amountPattern = POSITIVE_AMOUNT_PATTERN;
  protected readonly draft = signal<ClaimItemDraft | null>(null);
  protected readonly titleKey = computed(() => `accounting.claims.item.${this.isNew() ? 'add' : 'edit'}.${this.item().kind}`);
  protected readonly cents = computed(() => {
    const draft = this.draft();
    return draft ? itemCents(draft, this.options().mileageRateCents) : 0;
  });
  protected readonly complete = computed(() => {
    const draft = this.draft();
    return !!draft && isComplete(draft, this.options().mileageRateCents, this.options().today);
  });

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.draft.set(this.item()));
    });
  }

  protected set(change: Partial<ClaimItemDraft>): void {
    this.draft.update((draft) => draft && { ...draft, ...change });
  }

  protected submit(): void {
    const draft = this.draft();
    if (!draft) return;
    this.saved.emit(draft);
    this.open.set(false);
  }
}
