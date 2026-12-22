import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, euroInput, receiptsResponseSchema, type CashAuditResponse, type Ref } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { valueOr } from '../../../core/util/resource-value';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { centsOf, SIGNED_AMOUNT_PATTERN } from '../ui/amount';
import { EuroPipe } from '../ui/euro.pipe';

@Component({
  selector: 'vm-balance-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './balance-dialog.html',
})
export class BalanceDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly year = input.required<number>();
  readonly balance = input.required<CashAuditResponse['balances'][number] | null>();
  readonly saved = output<void>();

  protected readonly amountPattern = SIGNED_AMOUNT_PATTERN;
  protected readonly counted = signal('');
  protected readonly receiptId = signal('');
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => centsOf(this.counted()) !== null);
  private readonly proofs = rxResource({
    params: () => (this.open() ? true : undefined),
    stream: () => this.api.get(apiUrl('accounting', 'receipts'), receiptsResponseSchema, { view: 'open' }),
  });
  protected readonly receipts = computed<Ref[]>(() => {
    const open = valueOr(this.proofs, null)?.items.map(({ id, fileName }) => ({ id, name: fileName })) ?? [];
    const current = this.balance()?.receipt;
    return current && !open.some((receipt) => receipt.id === current.id) ? [{ id: current.id, name: current.fileName }, ...open] : open;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const balance = this.balance();
        this.counted.set(balance?.countedCents === null || !balance ? '' : euroInput(balance.countedCents));
        this.receiptId.set(balance?.receipt?.id ?? '');
      });
    });
  }

  protected submit(): void {
    const balance = this.balance();
    if (!balance) return;
    const countedCents = this.counted().trim() ? centsOf(this.counted()) : null;
    const body = { year: this.year(), accountId: balance.accountId, countedCents, receiptId: this.receiptId() || null };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'setAuditBalance'), body), { success: { key: 'accounting.audit.balanceSaved', params: { name: balance.name } } });
      if (done) this.saved.emit();
      return !!done;
    });
  }
}
