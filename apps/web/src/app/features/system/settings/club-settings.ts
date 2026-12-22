import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { apiUrl, isSquareLogo, LOGO_FILE_FIELD, LOGO_MAX_BYTES, LOGO_MIME_TYPES, updateClubBodySchema, type ConfigResponse } from '@vm-web/shared';

import { VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, VmSwitch, VmTextarea, VmToastService } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { BrandingStore } from '../../../core/branding/branding.store';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';

interface ClubForm {
  clubName: string;
  loginBanner: string;
  loginAutoRedirect: boolean;
}

@Component({
  selector: 'vm-club-settings',
  imports: [AutoSaveForm, SaveState, VmSwitch, VmCard, VmField, VmFieldLabel, VmFieldError, NgIcon, TranslocoPipe, VmButton, VmInput, VmTextarea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  templateUrl: './club-settings.html',
})
export class ClubSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly sonner = inject(VmToastService);
  private readonly transloco = inject(TranslocoService);
  protected readonly branding = inject(BrandingStore);

  readonly config = input.required<ConfigResponse>();
  readonly readonly = input(false);
  readonly changed = output<void>();

  protected readonly accept = LOGO_MIME_TYPES.join(',');
  protected readonly form = autoSave({
    initial: { clubName: '', loginBanner: '', loginAutoRedirect: false } as ClubForm,
    body: ({ clubName, loginBanner, loginAutoRedirect }) =>
      updateClubBodySchema.safeParse({ clubName, loginBanner: loginBanner.trim() || null, loginAutoRedirect }).data ?? null,
    save: (body) => this.api.postVoid(apiUrl('system', 'updateClub'), body),
    saved: () => this.afterChange(),
  });
  protected readonly clubNameError = computed(() => (this.form.status() === 'invalid' && !this.form.draft().clubName.trim() ? 'validation.required' : null));
  protected readonly uploading = signal(false);

  constructor() {
    effect(() => {
      const club = this.config().club;
      untracked(() =>
        this.form.load({
          clubName: club.clubName,
          loginBanner: club.loginBanner ?? '',
          loginAutoRedirect: club.loginAutoRedirect,
        }),
      );
    });
  }

  protected set<K extends keyof ClubForm>(key: K, value: ClubForm[K], timing: 'later' | 'now' = 'later'): void {
    this.form.update((current) => ({ ...current, [key]: value }), timing);
  }

  protected async upload(files: FileList | null): Promise<void> {
    const file = files?.[0];
    if (!file) return;
    if (!(LOGO_MIME_TYPES as readonly string[]).includes(file.type) || file.size > LOGO_MAX_BYTES) {
      this.sonner.error(this.transloco.translate('system.settings.club.logoInvalid'));
      return;
    }
    if ((await isNotSquare(file)) === true) {
      this.sonner.error(this.transloco.translate('system.settings.club.logoNotSquare'));
      return;
    }
    const form = new FormData();
    form.append(LOGO_FILE_FIELD, file, file.name);
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'uploadLogo'), form), {
      busy: this.uploading,
      success: { key: 'system.settings.club.logoUploaded' },
      onProblem: (problem) => {
        if (!(isApiProblem(problem) && problem.errors.some((e) => e.code === 'not_square'))) return false;
        this.sonner.error(this.transloco.translate('system.settings.club.logoNotSquare'));
        return true;
      },
    });
    if (done) this.afterChange();
  }

  protected async removeLogo(): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'removeLogo')), {
      success: { key: 'system.settings.club.logoRemoved' },
    });
    if (done) this.afterChange();
  }

  private afterChange(): void {
    this.changed.emit();
    this.branding.reload();
  }
}

async function isNotSquare(file: File): Promise<boolean | null> {
  if (file.type === 'image/svg+xml' || typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const square = isSquareLogo(bitmap.width, bitmap.height);
    bitmap.close();
    return !square;
  } catch {
    return null;
  }
}
