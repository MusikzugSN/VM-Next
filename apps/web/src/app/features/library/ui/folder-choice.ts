import { ChangeDetectionStrategy, Component, inject, model, signal } from '@angular/core';
import { apiUrl, folderListResponseSchema, type FolderListItem } from '@vm-web/shared';

import { VmCheckbox } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { debounced } from '../../../core/util/debounced';
import { ListState } from '../../../shared/ui/list-state';
import { SearchField } from '../../../shared/ui/search-field';

@Component({
  selector: 'vm-folder-choice',
  imports: [VmCheckbox, ListState, SearchField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  templateUrl: './folder-choice.html',
})
export class FolderChoice {
  private readonly api = inject(ApiClient);

  readonly chosen = model<readonly FolderListItem[]>([]);

  protected readonly search = signal('');
  private readonly query = debounced(this.search);

  protected readonly list = cursorList({
    params: () => ({ q: this.query().trim() || undefined }),
    fetch: (params, cursor) => this.api.get(apiUrl('folders', 'folderList'), folderListResponseSchema, { ...params, editable: 'true', cursor }),
  });

  protected isChosen(folder: FolderListItem): boolean {
    return this.chosen().some((f) => f.id === folder.id);
  }

  protected toggle(folder: FolderListItem, checked: boolean): void {
    this.chosen.update((current) => (checked ? [...current.filter((f) => f.id !== folder.id), folder] : current.filter((f) => f.id !== folder.id)));
  }
}
