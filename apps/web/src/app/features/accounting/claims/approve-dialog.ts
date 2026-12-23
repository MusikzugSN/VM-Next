import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { addDays, apiUrl, createdResponseSchema, type AccountingOptionsResponse, type ApproveClaimBody, type ClaimDetailsResponse } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { EuroPipe } from '../ui/euro.pipe';

@Component({
  selector: 'vm-approve-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, FormDialog, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './approve-dialog.html',
})
export class ApproveDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly claim = input.required<ClaimDetailsResponse>();
  readonly options = input.required<AccountingOptionsResponse>();
  readonly approved = output<void>();

  protected readonly accountId = signal('');
  protected readonly bookedOn = signal('');
  protected readonly categoryOf = signal<Readonly<Record<string, string>>>({});
  protected readonly donationCategoryId = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);

  protected readonly accounts = computed(() => this.options().accounts.filter((account) => account.canBook && !account.archived && account.ensemble.id === this.claim().ensemble.id));
  protected readonly expenses = computed(() => this.options().categories.filter((category) => category.direction === 'expense' && !category.archived));
  protected readonly incomes = computed(() => this.options().categories.filter((category) => category.direction === 'income' && !category.archived));
  protected readonly firstDay = computed(() => {
    const closed = this.options().closedThrough;
    return closed && addDays(closed, 1);
  });
  protected readonly body = computed<ApproveClaimBody | null>(() => {
    const { items, waived } = this.claim();
    const categories = items.map((item) => ({ itemId: item.id, categoryId: this.categoryOf()[item.id] ?? '' }));
    const [first, bookedOn] = [this.firstDay(), this.bookedOn()];
    if (!this.accountId() || !bookedOn || bookedOn > this.options().today || (first && bookedOn < first) || categories.some((choice) => !choice.categoryId)) return null;
    if (waived && !this.donationCategoryId()) return null;
    return { accountId: this.accountId(), bookedOn, categories, donationCategoryId: waived ? this.donationCategoryId() : null };
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.accountId.set(this.accounts().length === 1 ? this.accounts()[0].id : '');
        this.bookedOn.set(this.options().today);
        this.categoryOf.set({});
        this.donationCategoryId.set('');
        this.errors.set({});
      });
    });
  }

  protected choose(itemId: string, categoryId: string): void {
    this.categoryOf.update((chosen) => ({ ...chosen, [itemId]: categoryId }));
  }

  protected submit(): void {
    const body = this.body();
    if (!body) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('accounting', 'approveClaim', { claimId: this.claim().id }), body, createdResponseSchema), {
        success: { key: 'accounting.claims.approveDone' },
        onProblem: fieldProblemHandler(this.errors, () => undefined),
      });
      if (done) this.approved.emit();
      return !!done;
    });
  }
}
