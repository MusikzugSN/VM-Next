import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, type Receipt } from '@vm-web/shared';

import { PdfViewer } from '../../../shared/ui/pdf-viewer';

@Component({
  selector: 'vm-receipt-preview',
  imports: [TranslocoPipe, PdfViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './receipt-preview.html',
})
export class ReceiptPreview {
  readonly receipt = input.required<Pick<Receipt, 'id' | 'mime' | 'fileName'>>();

  protected readonly url = computed(() => apiUrl('accounting', 'receiptFile', { receiptId: this.receipt().id }));
}
