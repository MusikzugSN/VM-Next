import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { VmButton, VmDialogImports } from '@vm-web/ui';

import { VoiceChipPicker } from '../../shared/ui/voice-chip-picker';
import { VoiceContextStore } from '../voices/voice-context.store';

@Component({
  selector: 'vm-stand-in-dialog',
  imports: [TranslocoPipe, VmButton, VmDialogImports, VoiceChipPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './stand-in-dialog.html',
})
export class StandInDialog {
  private readonly voices = inject(VoiceContextStore);

  readonly open = model(false);

  protected readonly currentSet = computed<ReadonlySet<string>>(() => {
    const ids = this.voices.overrideIds();
    return new Set(ids.length === 1 ? ids : []);
  });

  protected choose(voiceId: string): void {
    this.voices.setOverride([voiceId]);
    this.open.set(false);
  }
}
