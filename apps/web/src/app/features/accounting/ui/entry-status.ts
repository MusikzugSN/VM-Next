import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { EntryKind } from '@vm-web/shared';
import { VmBadge } from '@vm-web/ui';

@Component({
  selector: 'vm-entry-status',
  imports: [TranslocoPipe, VmBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex flex-wrap gap-1.5' },
  templateUrl: './entry-status.html',
})
export class EntryStatus {
  readonly status = input.required<'draft' | 'posted'>();
  readonly kind = input<EntryKind>('booking');
  readonly brief = input(false);
}
