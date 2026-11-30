import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideTrash2 } from '@ng-icons/lucide';
import { EXITED_STATUS_KEY, SHORT_NAME_MAX, STATUTE_LIMITS, type MemberStatus } from '@vm-web/shared';

import { VmBadge, VmButton, VmCheckbox, VmIconButton, VmInput, VmTable } from '@vm-web/ui';

import { nextKey } from './statute-format';

@Component({
  selector: 'vm-statute-statuses',
  imports: [TranslocoPipe, NgIcon, VmBadge, VmButton, VmCheckbox, VmIconButton, VmInput, VmTable],
  viewProviders: [provideIcons({ lucidePlus, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  templateUrl: './statute-statuses.html',
})
export class StatuteStatuses {
  readonly statuses = model.required<MemberStatus[]>();
  readonly previous = input<readonly MemberStatus[] | null>(null);
  readonly readonly = input(false);
  readonly invalid = input<ReadonlySet<string>>(new Set());

  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly exitedKey = EXITED_STATUS_KEY;

  protected canAdd(): boolean {
    return this.statuses().length < STATUTE_LIMITS.statuses;
  }

  protected isNew(status: MemberStatus): boolean {
    const previous = this.previous();
    return previous !== null && !previous.some((p) => p.key === status.key);
  }

  protected patch(index: number, patch: Partial<MemberStatus>): void {
    this.statuses.update((list) => list.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  protected add(): void {
    const key = nextKey('status', this.statuses().map((s) => s.key));
    const exitedAt = this.statuses().findIndex((s) => s.key === EXITED_STATUS_KEY);
    const status: MemberStatus = { key, name: '', countsAsActive: false, canVote: false };
    this.statuses.update((list) => (exitedAt < 0 ? [...list, status] : [...list.slice(0, exitedAt), status, ...list.slice(exitedAt)]));
  }

  protected remove(index: number): void {
    this.statuses.update((list) => list.filter((_, i) => i !== index));
  }
}
