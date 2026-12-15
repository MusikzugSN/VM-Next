import { ChangeDetectionStrategy, Component, HostAttributeToken, inject, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'button[vm-chip]',
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideCheck })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    type: 'button',
    class: 'inline-flex h-control items-center gap-1.5 rounded-full border px-3 font-medium disabled:cursor-not-allowed disabled:opacity-50 xl:h-control-compact',
    '[class.border-primary]': 'selected()',
    '[class.bg-primary-soft]': 'selected()',
    '[class.text-primary]': 'selected()',
    '[class.border-input]': '!selected()',
    '[class.bg-background]': '!selected()',
    '[attr.aria-pressed]': 'isRadio ? null : selected()',
  },
  templateUrl: './vm-chip.html',
})
export class VmChip {
  readonly selected = input(false);
  protected readonly isRadio = inject(new HostAttributeToken('role'), { optional: true }) === 'radio';
}
