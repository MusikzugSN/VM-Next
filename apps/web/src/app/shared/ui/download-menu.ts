import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { VmButton, VmMenuImports } from '@vm-web/ui';

export type DownloadFormat = 'pdf' | 'excel' | 'csv' | 'json' | 'zip';

export interface DownloadOption {
  readonly href: string;
  readonly format: DownloadFormat;
  readonly labelKey?: string;
}

@Component({
  selector: 'vm-download-menu',
  imports: [TranslocoPipe, NgIcon, VmButton, ...VmMenuImports],
  templateUrl: './download-menu.html',
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DownloadMenu {
  readonly options = input.required<readonly DownloadOption[]>();
  readonly variant = input<'outlined' | 'filled' | 'text'>('outlined');
  readonly labelKey = input('common.actions.download');
  readonly labelParams = input<Record<string, unknown>>({});

  protected readonly single = computed(() => (this.options().length === 1 ? this.options()[0] : null));

  protected optionKey(option: DownloadOption): string {
    return option.labelKey ?? `common.formats.${option.format}`;
  }
}
