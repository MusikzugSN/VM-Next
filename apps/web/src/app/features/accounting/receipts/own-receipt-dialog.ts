import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CONTACT_MAX, OWN_RECEIPT_TEXT_MAX, uploadReceiptsResponseSchema, type Ref } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmTextarea } from '@vm-web/ui';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { centsOf, POSITIVE_AMOUNT_PATTERN } from '../ui/amount';

const EMPTY = { issuedOn: '', amount: '', recipient: '', purpose: '', reason: '' };

@Component({
  selector: 'vm-own-receipt-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmTextarea, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './own-receipt-dialog.html',
})
export class OwnReceiptDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(AccountingCountStore);

  readonly open = model(false);
  readonly ensembles = input.required<readonly Ref[]>();
  readonly today = input.required<string>();
  readonly created = output<void>();

  protected readonly contactMax = CONTACT_MAX;
  protected readonly textMax = OWN_RECEIPT_TEXT_MAX;
  protected readonly amountPattern = POSITIVE_AMOUNT_PATTERN;
  protected readonly ensembleId = signal('');
  protected readonly draft = signal(EMPTY);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly body = computed(() => {
    const { issuedOn, amount, recipient, purpose, reason } = this.draft();
    const amountCents = centsOf(amount);
    if (!this.ensembleId() || !issuedOn || !amountCents || amountCents < 0 || !recipient.trim() || !purpose.trim() || !reason.trim()) return null;
    return { ensembleId: this.ensembleId(), issuedOn, amountCents, recipient: recipient.trim(), purpose: purpose.trim(), reason: reason.trim() };
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.draft.set({ ...EMPTY, issuedOn: this.today() });
        this.ensembleId.set(this.ensembles().length === 1 ? this.ensembles()[0].id : '');
        this.errors.set({});
      });
    });
  }

  protected set(change: Partial<typeof EMPTY>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected submit(): void {
    const body = this.body();
    if (!body) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('accounting', 'createOwnReceipt'), body, uploadReceiptsResponseSchema), {
        success: { key: 'accounting.receipts.ownCreated' },
        onProblem: fieldProblemHandler(this.errors, () => undefined),
      });
      if (!done) return false;
      this.counts.refresh();
      this.created.emit();
      return true;
    });
  }
}
