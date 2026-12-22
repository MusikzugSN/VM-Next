import { ChangeDetectionStrategy, Component, effect, inject, input, output, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, UPLOAD_IMAGE_MODES, type ConfigResponse, type UploadImageMode } from '@vm-web/shared';

import { VmCard, VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';

@Component({
  selector: 'vm-upload-settings',
  imports: [AutoSaveForm, SaveState, VmCard, VmField, VmFieldLabel, VmSelect, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './upload-settings.html',
})
export class UploadSettings {
  private readonly api = inject(ApiClient);

  readonly config = input.required<ConfigResponse>();
  readonly readonly = input(false);
  readonly changed = output<void>();

  protected readonly modes = UPLOAD_IMAGE_MODES;
  protected readonly form = autoSave({
    initial: 'original' as UploadImageMode,
    body: (defaultImageMode: UploadImageMode) => ({ defaultImageMode }),
    save: (body) => this.api.postVoid(apiUrl('system', 'updateUploads'), body),
    saved: () => this.changed.emit(),
  });
  protected readonly mode = this.form.draft;

  constructor() {
    effect(() => {
      const mode = this.config().uploads.defaultImageMode;
      untracked(() => this.form.load(mode));
    });
  }

  protected select(value: string): void {
    const mode = UPLOAD_IMAGE_MODES.find((m) => m === value);
    if (mode) this.form.set(mode, 'now');
  }
}
