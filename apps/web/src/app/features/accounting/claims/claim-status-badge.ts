import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ClaimStatus } from '@vm-web/shared';
import { VmBadge } from '@vm-web/ui';

const TONES = { submitted: 'warning', approved: 'primary', paid: 'success', donated: 'success', rejected: 'error' } as const satisfies Record<ClaimStatus, string>;

@Component({
  selector: 'vm-claim-status-badge',
  imports: [TranslocoPipe, VmBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  templateUrl: './claim-status-badge.html',
})
export class ClaimStatusBadge {
  readonly status = input.required<ClaimStatus>();

  protected readonly tones = TONES;
}
