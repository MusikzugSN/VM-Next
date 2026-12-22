import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, euroInput, isValidIban, SHORT_NAME_MAX, type Account, type AccountType, type Ref } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { ToggleField } from '../../../shared/ui/toggle-field';
import { centsOf, SIGNED_AMOUNT_PATTERN } from '../ui/amount';

interface AccountDraft {
  name: string;
  type: AccountType;
  iban: string;
  numberPrefix: string;
  ensembleId: string;
  opening: string;
  openingOn: string;
  warnNegative: boolean;
}

const compactIban = (iban: string): string => iban.replace(/\s/g, '').toUpperCase();

@Component({
  selector: 'vm-account-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, FormDialog, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './account-dialog.html',
})
export class AccountDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly account = input<Account | null>(null);
  readonly ensembles = input.required<readonly Ref[]>();
  readonly saved = output<void>();

  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly amountPattern = SIGNED_AMOUNT_PATTERN;
  protected readonly types: readonly AccountType[] = ['bank', 'cash'];
  protected readonly draft = signal<AccountDraft>(this.emptyDraft());
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly fixed = computed(() => this.account()?.hasEntries === true);
  protected readonly ibanInvalid = computed(() => this.draft().type === 'bank' && !!this.draft().iban.trim() && !isValidIban(compactIban(this.draft().iban)));
  protected readonly body = computed(() => {
    const { opening, iban, ...draft } = this.draft();
    const openingCents = centsOf(opening);
    if (!draft.name.trim() || !draft.ensembleId || !draft.openingOn || openingCents === null || this.ibanInvalid()) return null;
    return { ...draft, name: draft.name.trim(), numberPrefix: draft.numberPrefix.trim().toUpperCase(), openingCents, iban: draft.type === 'bank' ? compactIban(iban) : '' };
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.errors.set({});
        this.draft.set(this.draftOf(this.account()));
      });
    });
  }

  protected set(change: Partial<AccountDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected setType(type: AccountType): void {
    this.set({ type, warnNegative: type === 'cash' });
  }

  protected submit(): void {
    const body = this.body();
    if (!body) return;
    const id = this.account()?.id;
    const url = id ? apiUrl('accounting', 'updateAccount', { accountId: id }) : apiUrl('accounting', 'createAccount');
    this.errors.set({});
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.postVoid(url, body), {
        success: { key: id ? 'accounting.accounts.saved' : 'accounting.accounts.created', params: { name: body.name } },
        onProblem: fieldProblemHandler(this.errors, () => undefined),
      });
      if (done) this.saved.emit();
      return !!done;
    });
  }

  private draftOf(account: Account | null): AccountDraft {
    if (!account) return { ...this.emptyDraft(), ensembleId: this.ensembles().length === 1 ? this.ensembles()[0].id : '' };
    const { name, type, iban, numberPrefix, ensemble, openingCents, openingOn, warnNegative } = account;
    return { name, type, iban: iban ?? '', numberPrefix, ensembleId: ensemble.id, opening: euroInput(openingCents), openingOn, warnNegative };
  }

  private emptyDraft(): AccountDraft {
    return { name: '', type: 'bank', iban: '', numberPrefix: '', ensembleId: '', opening: '0,00', openingOn: `${new Date().getFullYear()}-01-01`, warnNegative: false };
  }
}
