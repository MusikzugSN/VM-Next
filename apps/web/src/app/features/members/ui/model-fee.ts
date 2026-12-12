import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { MembershipModelRef } from '@vm-web/shared';

import { FeePipe } from './fee.pipe';

@Component({
  selector: 'vm-model-fee',
  imports: [TranslocoPipe, FeePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './model-fee.html',
})
export class ModelFee {
  readonly model = input.required<Pick<MembershipModelRef, 'annualFeeCents' | 'feeIsMinimum'>>();
}
