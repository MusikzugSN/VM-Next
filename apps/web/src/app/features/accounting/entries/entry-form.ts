import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { addDays, CONTACT_MAX, ENTRY_TEXT_MAX, isTaxableSphere, SPHERES, SPLITS_MAX, vatCents, VAT_RATES, type AccountingOptionsResponse, type EntryKind, type Sphere, type VatRate } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';

import { centsOf, type Direction } from '../ui/amount';
import { EuroPipe } from '../ui/euro.pipe';
import { restCents, withAmount, withSplit, withSplitAdded, withSplitRemoved, type EntryDraftState, type SplitDraft } from './entry-draft';

@Component({
  selector: 'vm-entry-form',
  imports: [TranslocoPipe, NgIcon, VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './entry-form.html',
})
export class EntryForm {
  readonly kind = input.required<EntryKind>();
  readonly draft = input.required<EntryDraftState>();
  readonly options = input.required<AccountingOptionsResponse>();
  readonly amountLocked = input(false);
  readonly errors = input<Record<string, string>>({});
  readonly draftChange = output<(draft: EntryDraftState) => EntryDraftState>();

  protected readonly textMax = ENTRY_TEXT_MAX;
  protected readonly contactMax = CONTACT_MAX;
  protected readonly splitsMax = SPLITS_MAX;
  protected readonly spheres = SPHERES;
  protected readonly vatRates = VAT_RATES;
  protected readonly directions: readonly Direction[] = ['expense', 'income'];
  protected readonly accounts = computed(() => this.options().accounts.filter((account) => (account.canBook && !account.archived) || account.id === this.draft().accountId || account.id === this.draft().counterAccountId));
  protected readonly firstDay = computed(() => {
    const closed = this.options().closedThrough;
    return closed ? addDays(closed, 1) : null;
  });
  protected readonly rest = computed(() => restCents(this.draft()));

  protected set(change: Partial<EntryDraftState>): void {
    this.draftChange.emit((draft) => ({ ...draft, ...change }));
  }

  protected setAmount(amount: string): void {
    this.draftChange.emit((draft) => withAmount(draft, amount));
  }

  protected setSplit(split: SplitDraft, change: Partial<SplitDraft>): void {
    this.draftChange.emit((draft) => withSplit(draft, split.key, change));
  }

  protected setCategory(split: SplitDraft, categoryId: string): void {
    this.setSplit(split, { categoryId, sphere: this.suggestedSphere(categoryId) ?? split.sphere });
  }

  protected setVatRate(split: SplitDraft, value: string): void {
    this.setSplit(split, { vatRate: Number(value) as VatRate });
  }

  protected addSplit(): void {
    this.draftChange.emit((draft) => withSplitAdded(draft));
  }

  protected removeSplit(split: SplitDraft): void {
    this.draftChange.emit((draft) => withSplitRemoved(draft, split.key));
  }

  protected categories(split: SplitDraft, direction: Direction) {
    return this.options().categories.filter((category) => category.direction === direction && (!category.archived || category.id === split.categoryId));
  }

  protected areas(split: SplitDraft) {
    return this.options().areas.filter((area) => !area.archived || area.id === split.areaId);
  }

  protected projects(split: SplitDraft) {
    return this.options().projects.filter((project) => !project.finished || project.id === split.projectId);
  }

  protected orderedDirections(): Direction[] {
    return this.draft().direction === 'income' ? ['income', 'expense'] : ['expense', 'income'];
  }

  protected suggestedSphere(categoryId: string): Sphere | undefined {
    return this.options().categories.find((category) => category.id === categoryId)?.sphere;
  }

  protected taxable(split: SplitDraft): boolean {
    return !!split.sphere && isTaxableSphere(split.sphere);
  }

  protected vatOf(split: SplitDraft): number {
    return vatCents(centsOf(split.amount) ?? 0, split.vatRate);
  }
}
