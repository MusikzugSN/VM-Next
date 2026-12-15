import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSearch } from '@ng-icons/lucide';

import { VmChip, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { filterVoiceGroups } from '../../core/voices/voice-groups';

@Component({
  selector: 'vm-voice-chip-picker',
  imports: [VmField, VmFieldLabel, VmInput, NgIcon, TranslocoPipe, VmChip],
  viewProviders: [provideIcons({ lucideSearch })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './voice-chip-picker.html',
})
export class VoiceChipPicker {
  private readonly voices = inject(VoiceContextStore);

  readonly selected = input<ReadonlySet<string>>(new Set());
  readonly max = input<number | null>(null);
  readonly idPrefix = input('voice-picker');
  readonly autofocus = input(false);
  readonly toggled = output<string>();

  protected readonly search = signal('');
  protected readonly groups = computed(() => filterVoiceGroups(this.voices.options(), this.search()));
  protected readonly full = computed(() => {
    const max = this.max();
    return max !== null && this.selected().size >= max;
  });

  private readonly searchInput = viewChild('searchInput', { read: ElementRef<HTMLInputElement> });

  constructor() {
    afterNextRender(() => {
      if (this.autofocus()) this.searchInput()?.nativeElement.focus();
    });
  }
}
