import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { apiUrl, receiptsResponseSchema, type AccountingOptionsResponse, type EntryDetailsResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton } from '@vm-web/ui';
import { firstValueFrom, map, type Observable } from 'rxjs';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { withQuery } from '../../../core/api/urls';
import { UploadReceiptsDialog } from '../receipts/upload-receipts-dialog';
import { receiptDetail } from '../ui/receipt-detail';
import { LinkDialog, type LinkOption } from '../ui/link-dialog';
import { ReceiptPreview } from '../ui/receipt-preview';

type LinkedReceipt = EntryDetailsResponse['receipts'][number];

@Component({
  selector: 'vm-entry-receipts',
  imports: [TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, LinkDialog, ReceiptPreview, UploadReceiptsDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './entry-receipts.html',
})
export class EntryReceipts {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly counts = inject(AccountingCountStore);

  readonly entry = input.required<EntryDetailsResponse>();
  readonly options = input.required<AccountingOptionsResponse>();
  readonly settle = input.required<() => Promise<boolean>>();
  readonly changed = output<void>();

  protected readonly linking = signal(false);
  protected readonly uploading = signal(false);
  protected readonly busy = signal(false);
  protected readonly draft = computed(() => this.entry().status === 'draft');
  protected readonly ensembleId = computed(() => this.options().accounts.find((account) => account.id === this.entry().accountId)?.ensemble.id ?? null);
  protected readonly loadOpen = (q: string): Observable<LinkOption[]> =>
    this.api
      .get(apiUrl('accounting', 'receipts'), receiptsResponseSchema, { view: 'open', q })
      .pipe(map(({ items }) => items.map((receipt) => ({ id: receipt.id, label: receipt.fileName, detail: receiptDetail(receipt) }))));

  protected downloadUrl(receipt: LinkedReceipt): string {
    return withQuery(apiUrl('accounting', 'receiptFile', { receiptId: receipt.id }), { download: true });
  }

  protected async link(receiptIds: readonly string[]): Promise<void> {
    if (!(await this.settle()())) return;
    const done = await this.actions.run(
      async () => {
        for (const receiptId of receiptIds) await firstValueFrom(this.api.postVoid(this.url('linkReceipt'), { receiptId }));
      },
      { busy: this.busy },
    );
    if (done) this.linking.set(false);
    this.refresh();
  }

  protected async unlink(receipt: LinkedReceipt): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.postVoid(this.url('unlinkReceipt'), { receiptId: receipt.id }), {
      success: { key: 'accounting.entry.receiptUnlinked', params: { name: receipt.fileName }, undo: () => void this.link([receipt.id]) },
    });
    if (done) this.refresh();
  }

  private refresh(): void {
    this.counts.refresh();
    this.changed.emit();
  }

  private url(route: 'linkReceipt' | 'unlinkReceipt'): string {
    return apiUrl('accounting', route, { entryId: this.entry().id });
  }
}
