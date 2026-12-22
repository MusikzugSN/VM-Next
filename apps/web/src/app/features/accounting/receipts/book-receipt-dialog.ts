import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, createdResponseSchema, type AccountingOptionsResponse, type Receipt } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-book-receipt-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmSelect, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './book-receipt-dialog.html',
})
export class BookReceiptDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(AccountingCountStore);
  private readonly router = inject(Router);

  readonly open = model(false);
  readonly receipt = input.required<Receipt | null>();
  readonly options = input.required<AccountingOptionsResponse>();

  protected readonly accounts = computed(() => this.options().accounts.filter((account) => account.canBook && !account.archived));
  protected readonly accountId = signal('');
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const own = this.accounts().filter((account) => account.ensemble.id === this.receipt()?.ensemble.id);
        this.accountId.set(own.length === 1 ? own[0].id : this.accounts().length === 1 ? this.accounts()[0].id : '');
      });
    });
  }

  protected submit(): void {
    const receipt = this.receipt();
    if (!receipt) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('accounting', 'createFromReceipt', { receiptId: receipt.id }), { accountId: this.accountId() }, createdResponseSchema));
      if (!done) return false;
      this.counts.refresh();
      void this.router.navigateByUrl(appPath(APP_ROUTES.accounting.entry, { entryId: done.value.id }));
      return true;
    });
  }
}
