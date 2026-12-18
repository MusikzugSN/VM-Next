import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import type { MemberHeaderResponse } from '@vm-web/shared';
import { VmBadge, VmButton } from '@vm-web/ui';

import { initials } from '../../../core/branding/branding.store';

@Component({
  selector: 'vm-member-head',
  imports: [TranslocoPipe, NgIcon, DatePipe, VmBadge, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 md:flex-row md:items-start md:justify-between' },
  templateUrl: './member-head.html',
})
export class MemberHead {
  readonly member = input.required<MemberHeaderResponse>();
  readonly exit = output<void>();
  readonly remove = output<void>();

  protected readonly initialsOf = initials;
}
