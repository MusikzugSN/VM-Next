import { ChangeDetectionStrategy, Component, effect, inject, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { MAX_PROFILE_VOICES, apiUrl } from '@vm-web/shared';
import { firstValueFrom } from 'rxjs';

import { VmButton, VmDialogImports } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { ActionRunner } from '../../../core/actions/action-runner';
import { VoiceContextStore } from '../../../core/voices/voice-context.store';
import { filterVoiceGroups } from '../../../core/voices/voice-groups';
import { toggleSetItem } from '../../../core/util/sets';
import { VoiceChipPicker } from '../../../shared/ui/voice-chip-picker';

export { filterVoiceGroups };

@Component({
  selector: 'vm-voice-selection-dialog',
  imports: [PluralPipe, TranslocoPipe, VmButton, VmDialogImports, VoiceChipPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './voice-selection-dialog.html',
})
export class VoiceSelectionDialog {
  private readonly api = inject(ApiClient);
  private readonly voices = inject(VoiceContextStore);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly postponed = output<void>();
  readonly saved = output<void>();

  protected readonly maxVoices = MAX_PROFILE_VOICES;
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly saving = signal(false);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.selected.set(new Set(this.voices.profileVoices().map((voice) => voice.id)));
      });
    });
  }

  protected toggle(id: string): void {
    this.selected.update((current) => toggleSetItem(current, id, MAX_PROFILE_VOICES));
  }

  protected later(): void {
    this.open.set(false);
    this.postponed.emit();
  }

  protected async save(): Promise<void> {
    this.saving.set(true);
    await this.actions.run(async () => {
      await firstValueFrom(this.api.postVoid(apiUrl('me', 'setVoices'), { voiceIds: [...this.selected()] }));
      this.voices.reload();
      this.actions.notify('me.voices.saved');
      this.open.set(false);
      this.saved.emit();
    });
    this.saving.set(false);
  }
}
