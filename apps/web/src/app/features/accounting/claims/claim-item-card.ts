import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCar, lucideFileQuestionMark, lucideReceiptText } from '@ng-icons/lucide';
import { VmBadge, VmCard, VmFieldError, VmIconButton } from '@vm-web/ui';

import { EuroPipe } from '../ui/euro.pipe';
import { itemCents, type ClaimItemDraft } from './claim-draft';

const ICONS = { receipt: 'lucideReceiptText', travel: 'lucideCar', missing: 'lucideFileQuestionMark' } as const satisfies Record<ClaimItemDraft['kind'], string>;

@Component({
  selector: 'vm-claim-item-card',
  imports: [DatePipe, TranslocoPipe, NgIcon, VmBadge, VmCard, VmFieldError, VmIconButton, EuroPipe],
  viewProviders: [provideIcons({ lucideCar, lucideFileQuestionMark, lucideReceiptText })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './claim-item-card.html',
})
export class ClaimItemCard {
  readonly item = input.required<ClaimItemDraft>();
  readonly rateCents = input.required<number>();
  readonly problem = input<string | null>(null);
  readonly locked = input(false);
  readonly edit = output<void>();
  readonly removed = output<void>();

  protected readonly icons = ICONS;
  protected readonly cents = computed(() => itemCents(this.item(), this.rateCents()));
  protected readonly photo = signal<string | null>(null);

  constructor() {
    const file = computed(() => this.item().file);
    effect((onCleanup) => {
      const image = file();
      if (!image?.type.startsWith('image/')) return this.photo.set(null);
      const url = URL.createObjectURL(image);
      this.photo.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }
}
