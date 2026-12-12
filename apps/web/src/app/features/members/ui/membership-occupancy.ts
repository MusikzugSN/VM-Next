import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { MembershipDetail } from '@vm-web/shared';
import { VmBadge, VmCard } from '@vm-web/ui';

import { DayMonthPipe } from './day-month.pipe';

@Component({
  selector: 'vm-membership-occupancy',
  imports: [TranslocoPipe, VmBadge, VmCard, DayMonthPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid gap-4 sm:grid-cols-3' },
  templateUrl: './membership-occupancy.html',
})
export class MembershipOccupancy {
  readonly membership = input.required<MembershipDetail>();

  protected year(date: string): string {
    return date.slice(0, 4);
  }
}
