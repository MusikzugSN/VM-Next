import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChangeRequest } from '@vm-web/shared';
import { VmBadge } from '@vm-web/ui';

export function changeTone(state: ChangeRequest['state']): 'warning' | 'success' | 'error' | 'neutral' | 'tertiary' {
  return state === 'open' ? 'warning' : state === 'scheduled' ? 'tertiary' : state === 'applied' ? 'success' : state === 'rejected' ? 'error' : 'neutral';
}

@Component({
  selector: 'vm-change-request-item',
  imports: [TranslocoPipe, DatePipe, VmBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  templateUrl: './change-request-item.html',
})
export class ChangeRequestItem {
  readonly request = input.required<ChangeRequest>();
  readonly showMember = input(false);

  protected readonly tone = changeTone;
}
