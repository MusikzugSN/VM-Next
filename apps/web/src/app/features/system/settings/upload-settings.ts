import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, UPLOAD_IMAGE_MODES, type ConfigResponse, type UploadImageMode } from '@vm-web/shared';

import { VmButton, VmCard, VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';

@Component({
  selector: 'vm-upload-settings',
  imports: [VmCard, VmField, VmFieldLabel, VmSelect, TranslocoPipe, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './upload-settings.html',
})
export class UploadSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly config = input.required<ConfigResponse>();
  readonly readonly = input(false);
  readonly changed = output<void>();

  protected readonly modes = UPLOAD_IMAGE_MODES;
  protected readonly mode = signal<UploadImageMode>('original');

  constructor() {
    effect(() => {
      const mode = this.config().uploads.defaultImageMode;
      untracked(() => this.mode.set(mode));
    });
  }

  protected select(value: string): void {
    const mode = UPLOAD_IMAGE_MODES.find((m) => m === value);
    if (mode) this.mode.set(mode);
  }

  protected async save(): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'updateUploads'), { defaultImageMode: this.mode() }), {
      success: { key: 'system.settings.saved' },
    });
    if (done) this.changed.emit();
  }
}
