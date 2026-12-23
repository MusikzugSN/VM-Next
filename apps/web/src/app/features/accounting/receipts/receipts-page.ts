import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideReceiptText } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, appPath, entriesResponseSchema, RECEIPT_RETENTION_YEARS, RECEIPT_VIEWS, receiptsResponseSchema, type Receipt, type ReceiptView } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmDialogImports, VmIconButton } from '@vm-web/ui';
import { map, tap, type Observable } from 'rxjs';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { withQuery } from '../../../core/api/urls';
import { debounced } from '../../../core/util/debounced';
import { valueOr } from '../../../core/util/resource-value';
import { searchTerm } from '../../../core/util/search-term';
import { ListState } from '../../../shared/ui/list-state';
import { SearchField } from '../../../shared/ui/search-field';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { TabNav, type Tab } from '../../../shared/ui/tab-nav';
import { accountingOptions } from '../ui/accounting-options';
import { EuroPipe } from '../ui/euro.pipe';
import { LinkDialog, type LinkOption } from '../ui/link-dialog';
import { entryDetail } from '../ui/receipt-detail';
import { ReceiptPreview } from '../ui/receipt-preview';
import { BookReceiptDialog } from './book-receipt-dialog';
import { OwnReceiptDialog } from './own-receipt-dialog';
import { UploadReceiptsDialog } from './upload-receipts-dialog';

@Component({
  selector: 'vm-receipts-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmDialogImports, VmIconButton, ListState, SearchField, SectionProblem, TabNav, EuroPipe, LinkDialog, ReceiptPreview, BookReceiptDialog, OwnReceiptDialog, UploadReceiptsDialog],
  viewProviders: [provideIcons({ lucideReceiptText })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receipts-page.html',
})
export class ReceiptsPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly counts = inject(AccountingCountStore);

  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.accounting.receipts;
  protected readonly retentionYears = RECEIPT_RETENTION_YEARS;
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly view = computed<ReceiptView>(() => RECEIPT_VIEWS.find((view) => view === this.tab()) ?? 'all');
  protected readonly options = accountingOptions();
  protected readonly ensembles = computed(() => valueOr(this.options, null)?.receiptEnsembles ?? []);
  private readonly openCount = signal<number | null>(null);
  protected readonly list = cursorList({
    params: () => ({ view: this.view(), q: searchTerm(this.query()) }),
    fetch: (params, cursor) => this.api.get(apiUrl('accounting', 'receipts'), receiptsResponseSchema, { ...params, cursor }).pipe(tap(({ openCount }) => this.openCount.set(openCount))),
  });
  protected readonly tabs = computed<Tab[]>(() =>
    RECEIPT_VIEWS.map((view) => ({ id: view, labelKey: `accounting.receipts.views.${view}`, count: view === 'open' ? this.openCount() : null })),
  );
  protected readonly emptyKey = computed(() => (this.view() === 'all' && !searchTerm(this.search()) ? 'accounting.receipts.empty' : 'accounting.receipts.noMatch'));

  protected readonly uploading = signal(false);
  protected readonly creatingOwn = signal(false);
  protected readonly current = signal<Receipt | null>(null);
  protected readonly previewing = signal(false);
  protected readonly booking = signal(false);
  protected readonly linking = signal(false);
  protected readonly busy = signal(false);
  protected readonly loadEntries = (q: string): Observable<LinkOption[]> =>
    this.api
      .get(apiUrl('accounting', 'entries'), entriesResponseSchema, { q, view: 'without-receipt' })
      .pipe(map(({ items }) => items.map((entry) => ({ id: entry.id, label: entry.text, detail: entryDetail(entry) }))));

  protected start(receipt: Receipt, dialog: 'previewing' | 'booking' | 'linking'): void {
    this.current.set(receipt);
    this[dialog].set(true);
  }

  protected claimPath(claimId: string): string {
    return appPath(APP_ROUTES.accounting.claim, { claimId });
  }

  protected entryPath(entryId: string): string {
    return appPath(APP_ROUTES.accounting.entry, { entryId });
  }

  protected downloadUrl(receipt: Receipt): string {
    return withQuery(apiUrl('accounting', 'receiptFile', { receiptId: receipt.id }), { download: true });
  }

  protected async link(entryId: string): Promise<void> {
    const receipt = this.current();
    if (!receipt) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'linkReceipt', { entryId }), { receiptId: receipt.id }), {
      busy: this.busy,
      success: { key: 'accounting.receipts.linkDone', params: { name: receipt.fileName } },
    });
    if (!done) return;
    this.linking.set(false);
    this.refresh();
  }

  protected async remove(receipt: Receipt): Promise<void> {
    const params = { name: receipt.fileName };
    const done = await this.confirm.confirmedDelete('accounting.receipts.deleteTitle', 'accounting.receipts.deleteText', params, () => this.api.postVoid(apiUrl('accounting', 'deleteReceipt', { receiptId: receipt.id })), {
      success: { key: 'accounting.receipts.deleted', params },
    });
    if (done) this.refresh();
  }

  protected refresh(): void {
    this.counts.refresh();
    this.list.reload();
  }
}
