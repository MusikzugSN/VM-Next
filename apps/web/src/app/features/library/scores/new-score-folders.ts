import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideX } from '@ng-icons/lucide';
import { apiUrl, FOLDER_NUMBER_MAX, folderNumberingResponseSchema, SCORE_CREATE_FOLDERS_MAX, type FolderListItem } from '@vm-web/shared';
import { firstValueFrom } from 'rxjs';

import { VmButton, VmCard, VmFieldError, VmIconButton, VmInput } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { FolderChoice } from '../ui/folder-choice';

export interface NewScoreFolder {
  folder: FolderListItem;
  number: string;
}

@Component({
  selector: 'vm-new-score-folders',
  imports: [TranslocoPipe, NgIcon, VmButton, VmCard, VmFieldError, VmIconButton, VmInput, FormDialog, FolderChoice],
  viewProviders: [provideIcons({ lucidePlus, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-score-folders.html',
})
export class NewScoreFolders {
  private readonly api = inject(ApiClient);

  readonly value = model<readonly NewScoreFolder[]>([]);
  readonly errors = input<Record<string, string>>({});

  protected readonly numberMax = FOLDER_NUMBER_MAX;
  protected readonly folderMax = SCORE_CREATE_FOLDERS_MAX;
  protected readonly choosing = signal(false);
  protected readonly draft = signal<readonly FolderListItem[]>([]);
  protected readonly nextNumbers = signal<Record<string, string>>({});

  protected openChoice(): void {
    this.draft.set(this.value().map((entry) => entry.folder));
    this.choosing.set(true);
  }

  protected applyChoice(): void {
    if (this.draft().length > SCORE_CREATE_FOLDERS_MAX) return;
    const current = new Map(this.value().map((entry) => [entry.folder.id, entry]));
    this.value.set(this.draft().map((folder) => current.get(folder.id) ?? { folder, number: '' }));
    for (const folder of this.draft()) if (!(folder.id in this.nextNumbers())) void this.loadNextNumber(folder.id);
    this.choosing.set(false);
  }

  protected setNumber(folderId: string, number: string): void {
    this.value.update((entries) => entries.map((entry) => (entry.folder.id === folderId ? { ...entry, number } : entry)));
  }

  protected remove(folderId: string): void {
    this.value.update((entries) => entries.filter((entry) => entry.folder.id !== folderId));
  }

  protected errorOf(index: number): string | undefined {
    return this.errors()[`folders/${index}/number`] ?? this.errors()[`folders/${index}/folderId`];
  }

  private async loadNextNumber(folderId: string): Promise<void> {
    try {
      const numbering = await firstValueFrom(this.api.get(apiUrl('folders', 'numbering', { folderId }), folderNumberingResponseSchema));
      this.nextNumbers.update((numbers) => ({ ...numbers, [folderId]: numbering.startNumber }));
    } catch {
      this.nextNumbers.update((numbers) => ({ ...numbers, [folderId]: '' }));
    }
  }
}
