import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, appPath, CLAIM_FILE_FIELD, CLAIM_ITEMS_MAX, CLAIM_META_FIELD, claimOptionsResponseSchema, createdResponseSchema, ENTRY_TEXT_MAX, RECEIPT_ACCEPT } from '@vm-web/shared';
import { VmButton, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { focusElement } from '../../../core/a11y/focus';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { PendingChanges } from '../../../core/forms/pending-changes';
import { BackLink } from '../../../shared/ui/back-link';
import { FormProblems } from '../../../shared/ui/form-problems';
import { PageProblem } from '../../../shared/ui/page-problem';
import { RequiredHint } from '../../../shared/ui/required-hint';
import { EuroPipe } from '../ui/euro.pipe';
import { EMPTY_CLAIM, filesOf, ibanFits, ibanText, metaOf, nextKey, paidBy, problemsByItem, totalCents, withItem, type ClaimDraft, type ClaimItemDraft } from './claim-draft';
import { ClaimItemCard } from './claim-item-card';
import { ClaimItemDialog } from './claim-item-dialog';

@Component({
  selector: 'vm-new-claim-page',
  imports: [TranslocoPipe, NgIcon, VmButton, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, BackLink, FormProblems, PageProblem, RequiredHint, EuroPipe, ClaimItemCard, ClaimItemDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-claim-page.html',
})
export class NewClaimPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(AccountingCountStore);
  private readonly router = inject(Router);

  protected readonly listPath = APP_ROUTES.me.claims;
  protected readonly titleMax = ENTRY_TEXT_MAX;
  protected readonly itemsMax = CLAIM_ITEMS_MAX;
  protected readonly accept = RECEIPT_ACCEPT;
  protected readonly options = rxResource({ stream: () => this.api.get(apiUrl('accounting', 'claimOptions'), claimOptionsResponseSchema) });
  protected readonly draft = signal<ClaimDraft>(EMPTY_CLAIM);
  protected readonly openItem = signal<ClaimItemDraft | null>(null);
  protected readonly dialogOpen = signal(false);
  protected readonly fileProblems = signal<Record<number, string>>({});
  protected readonly ibanChecked = signal(false);
  protected readonly busy = signal(false);
  private readonly touched = signal(false);
  private readonly addButtons = viewChild<ElementRef<HTMLElement>>('addButtons');

  protected readonly chooseEnsemble = computed(() => {
    if (!this.options.hasValue()) return false;
    const { ensembles, projects } = this.options.value();
    return ensembles.length > 1 && !projects.find((project) => project.id === this.draft().projectId)?.ensemble;
  });
  protected readonly paidBy = computed(() => {
    if (!this.options.hasValue()) return null;
    const id = paidBy(this.draft(), this.options.value());
    return this.options.value().ensembles.find((ensemble) => ensemble.id === id)?.name ?? null;
  });
  protected readonly meta = computed(() => (this.options.hasValue() ? metaOf(this.draft(), this.options.value()) : null));
  protected readonly sum = computed(() => (this.options.hasValue() ? totalCents(this.draft().items, this.options.value().mileageRateCents) : 0));
  protected readonly ibanInvalid = computed(() => this.ibanChecked() && !!this.draft().iban.trim() && !ibanFits(this.draft().iban));
  private readonly knownIban = computed(() => {
    if (!this.options.hasValue()) return null;
    const { profileIban, lastIban } = this.options.value();
    if (profileIban) return { text: ibanText(profileIban), hintKey: 'accounting.claims.ibanFromProfile' };
    return lastIban ? { text: ibanText(lastIban), hintKey: 'accounting.claims.ibanRemembered' } : null;
  });
  protected readonly ibanHintKey = computed(() => (this.draft().iban === this.knownIban()?.text ? this.knownIban()?.hintKey : null));
  protected readonly isNew = computed(() => !this.draft().items.some((item) => item.key === this.openItem()?.key));

  constructor() {
    effect(() => {
      const iban = this.knownIban()?.text;
      if (iban) untracked(() => this.draft.update((draft) => (draft.iban ? draft : { ...draft, iban })));
    });
    const release = inject(PendingChanges).register({ pending: () => this.touched(), settle: () => Promise.resolve(false), discard: () => this.touched.set(false) });
    inject(DestroyRef).onDestroy(release);
  }

  protected set(change: Partial<ClaimDraft>): void {
    this.touched.set(true);
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.start({ kind: 'receipt', file });
  }

  protected start(change: Pick<ClaimItemDraft, 'kind' | 'file'>): void {
    const spentOn = this.options.hasValue() ? this.options.value().today : '';
    this.edit({ key: nextKey(this.draft().items), text: '', spentOn, amount: '', km: '', reason: '', ...change });
  }

  protected edit(item: ClaimItemDraft): void {
    this.openItem.set(item);
    this.dialogOpen.set(true);
  }

  protected save(item: ClaimItemDraft): void {
    this.touched.set(true);
    this.draft.update((draft) => withItem(draft, item));
  }

  protected remove(item: ClaimItemDraft): void {
    this.set({ items: this.draft().items.filter((candidate) => candidate.key !== item.key) });
    this.fileProblems.set({});
    const button = this.addButtons()?.nativeElement;
    if (button) focusElement(button);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.ibanChecked.set(true);
    if (this.meta() && !this.busy()) void this.send();
  }

  private async send(): Promise<void> {
    const items = this.draft().items;
    const form = new FormData();
    form.append(CLAIM_META_FIELD, JSON.stringify(this.meta()));
    for (const file of filesOf(items)) form.append(CLAIM_FILE_FIELD, file, file.name);
    const done = await this.actions.runOnce(() => this.api.uploadWithProgress(apiUrl('accounting', 'createClaim'), form, createdResponseSchema, () => undefined), {
      busy: this.busy,
      success: { key: 'accounting.claims.submitDone' },
      onProblem: (problem) => this.showFileProblems(problem, items),
    });
    if (!done) return;
    this.touched.set(false);
    this.counts.refresh();
    void this.router.navigateByUrl(appPath(APP_ROUTES.me.claim, { claimId: done.value.id }));
  }

  private showFileProblems(problem: unknown, items: readonly ClaimItemDraft[]): boolean {
    const problems = isApiProblem(problem) ? problemsByItem(items, problem.fieldErrors('/files')) : {};
    this.fileProblems.set(problems);
    return Object.keys(problems).length > 0;
  }
}
