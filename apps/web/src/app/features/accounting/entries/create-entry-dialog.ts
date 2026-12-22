import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, createdResponseSchema, ENTRY_TEXT_MAX, type CreateEntryBody } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { valueOr } from '../../../core/util/resource-value';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { accountingOptions } from '../ui/accounting-options';
import { centsOf, POSITIVE_AMOUNT_PATTERN, signOf, type Direction } from '../ui/amount';

@Component({
  selector: 'vm-create-entry-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, FormDialog, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './create-entry-dialog.html',
})
export class CreateEntryDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);
  private readonly counts = inject(AccountingCountStore);

  readonly open = model(false);
  readonly kind = input<'booking' | 'transfer'>('booking');

  protected readonly amountPattern = POSITIVE_AMOUNT_PATTERN;
  protected readonly textMax = ENTRY_TEXT_MAX;
  protected readonly options = accountingOptions(this.open);
  protected readonly accounts = computed(() => (valueOr(this.options, null)?.accounts ?? []).filter((account) => account.canBook && !account.archived));
  protected readonly today = computed(() => valueOr(this.options, null)?.today ?? '');
  protected readonly direction = signal<Direction>('expense');
  protected readonly accountId = signal('');
  protected readonly counterAccountId = signal('');
  protected readonly bookedOn = signal('');
  protected readonly amount = signal('');
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly body = computed<CreateEntryBody | null>(() => {
    const cents = centsOf(this.amount());
    const transfer = this.kind() === 'transfer';
    if (!cents || cents < 0 || !this.accountId() || !this.bookedOn() || !this.text().trim() || (transfer && !this.counterAccountId())) return null;
    return {
      kind: this.kind(),
      accountId: this.accountId(),
      counterAccountId: transfer ? this.counterAccountId() : null,
      bookedOn: this.bookedOn(),
      amountCents: transfer ? cents : cents * signOf(this.direction()),
      text: this.text().trim(),
    };
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.direction.set('expense');
        this.counterAccountId.set('');
        this.amount.set('');
        this.text.set('');
        this.errors.set({});
      });
    });
    effect(() => {
      const [accounts, today] = [this.accounts(), this.today()];
      if (!today || !this.open()) return;
      untracked(() => {
        this.bookedOn.set(this.bookedOn() || today);
        if (accounts.length === 1 || !accounts.some((account) => account.id === this.accountId())) this.accountId.set(accounts.length === 1 ? accounts[0].id : '');
      });
    });
  }

  protected submit(): void {
    const body = this.body();
    if (!body) return;
    this.errors.set({});
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const created = await this.actions.runOnce(() => this.api.post(apiUrl('accounting', 'createEntry'), body, createdResponseSchema), { onProblem: fieldProblemHandler(this.errors, () => undefined) });
      if (!created) return false;
      this.counts.refresh();
      this.bookedOn.set('');
      void this.router.navigateByUrl(appPath(APP_ROUTES.accounting.entry, { entryId: created.value.id }));
      return true;
    });
  }
}
