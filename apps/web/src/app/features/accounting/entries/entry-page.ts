import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, appPath, entryDetailsResponseSchema, type EntryProblem } from '@vm-web/shared';
import { VmButton, VmCard } from '@vm-web/ui';

import { focusElement } from '../../../core/a11y/focus';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { usePageName } from '../../../core/layout/page';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { BackLink } from '../../../shared/ui/back-link';
import { PageProblem } from '../../../shared/ui/page-problem';
import { RequiredHint } from '../../../shared/ui/required-hint';
import { SaveState } from '../../../shared/ui/save-state';
import { accountingOptions } from '../ui/accounting-options';
import { EntryStatus } from '../ui/entry-status';
import { bodyOf, draftErrors, draftOf, EMPTY_DRAFT, problemsOf, type EntryDraftState } from './entry-draft';
import { EntryForm } from './entry-form';
import { EntryReceipts } from './entry-receipts';
import { EntryView } from './entry-view';
import { ReverseDialog } from './reverse-dialog';

@Component({
  selector: 'vm-entry-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, VmButton, VmCard, AutoSaveForm, BackLink, PageProblem, RequiredHint, SaveState, EntryForm, EntryReceipts, EntryStatus, EntryView, ReverseDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entry-page.html',
})
export class EntryPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly counts = inject(AccountingCountStore);
  private readonly router = inject(Router);

  readonly entryId = input.required<string>();

  protected readonly listPath = APP_ROUTES.accounting.entries;
  protected readonly details = rxResource({
    params: () => this.entryId(),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'entryDetails', { entryId: params }), entryDetailsResponseSchema),
  });
  protected readonly entry = computed(() => (this.details.hasValue() ? this.details.value() : null));
  protected readonly options = accountingOptions();
  protected readonly editable = computed(() => this.entry()?.status === 'draft' && this.entry()?.canEdit === true);
  protected readonly canReverse = computed(() => {
    const entry = this.entry();
    return !!entry && entry.status === 'posted' && entry.kind !== 'reversal' && !entry.reversedBy && entry.canEdit;
  });
  protected readonly form = autoSave({
    initial: EMPTY_DRAFT,
    body: bodyOf,
    save: (body) => this.api.postVoid(apiUrl('accounting', 'updateEntry', { entryId: this.entryId() }), body),
  });
  protected readonly errors = computed<Record<string, string>>(() => (this.form.status() === 'invalid' ? { ...this.form.fieldErrors(), ...draftErrors(this.form.draft()) } : {}));
  protected readonly busy = signal(false);
  protected readonly reversing = signal(false);
  private readonly attempted = signal(false);
  protected readonly missing = computed<EntryProblem[]>(() => {
    const entry = this.entry();
    return entry && this.attempted() ? problemsOf(entry.kind, this.form.draft()) : [];
  });
  private readonly missingBox = viewChild<ElementRef<HTMLElement>>('missingBox');
  protected readonly settle = (): Promise<boolean> => this.form.settle();

  constructor() {
    usePageName(() => this.entry()?.number ?? this.entry()?.text);
    effect(() => {
      const entry = this.entry();
      if (entry?.status === 'draft') untracked(() => this.form.load(draftOf(entry)));
    });
  }

  protected changeDraft(change: (draft: EntryDraftState) => EntryDraftState): void {
    this.form.update(change);
  }

  protected claimPath(claimId: string): string {
    return appPath(APP_ROUTES.accounting.claim, { claimId });
  }

  protected entryPath(entryId: string): string {
    return appPath(APP_ROUTES.accounting.entry, { entryId });
  }

  protected async post(): Promise<void> {
    this.attempted.set(true);
    if (this.missing().length) {
      setTimeout(() => {
        const box = this.missingBox()?.nativeElement;
        if (box) focusElement(box);
      });
      return;
    }
    if (!(await this.form.settle())) return;
    if (!(await this.confirm.confirm('accounting.entry.postTitle', 'accounting.entry.postText', {}, 'accounting.entry.post'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'postEntry', { entryId: this.entryId() })), { busy: this.busy, success: { key: 'accounting.entry.postDone' } });
    if (done) this.reload();
  }

  protected async remove(): Promise<void> {
    const done = await this.confirm.confirmedDelete('accounting.entry.deleteTitle', 'accounting.entry.deleteText', {}, () => this.api.postVoid(apiUrl('accounting', 'deleteEntry', { entryId: this.entryId() })), {
      success: { key: 'accounting.entry.deleted' },
    });
    if (!done) return;
    this.form.discard();
    this.counts.refresh();
    void this.router.navigateByUrl(this.listPath);
  }

  protected showReversal(entryId: string): void {
    void this.router.navigateByUrl(this.entryPath(entryId));
  }

  protected reload(): void {
    this.counts.refresh();
    this.details.reload();
  }
}
