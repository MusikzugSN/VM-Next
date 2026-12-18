import { FOLDER_NUMBER_MAX, FOLDER_NUMBER_SUFFIX_LENGTH, SHORT_NAME_MAX } from '@vm-web/shared';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucidePlus, lucidePrinter, lucideTrash2, lucideX } from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  folderDetailsResponseSchema,
  folderEntriesResponseSchema,
  folderScoreCandidatesResponseSchema,
  type FolderEntry,
} from '@vm-web/shared';
import { type Observable } from 'rxjs';

import { VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSwitch } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { debounced } from '../../../core/util/debounced';
import { ListState } from '../../../shared/ui/list-state';
import { PageProblem } from '../../../shared/ui/page-problem';
import { SearchField } from '../../../shared/ui/search-field';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { ScorePicker, type CandidatePage, type PickedScore } from '../ui/score-picker';
import { usePageName } from '../../../core/layout/page';
import { PrintLauncher } from '../../../core/actions/pending-features';
import { selectOr } from '../../../core/util/resource-value';
import { RequiredHint } from '../../../shared/ui/required-hint';

@Component({
  selector: 'vm-library-edit-folder-page',
  imports: [RequiredHint, VmSwitch, VmCard, VmField, VmFieldLabel, VmFieldError, 
    FormDialog,
    RouterLink,
    NgIcon,
    TranslocoPipe,
    PluralPipe,
    VmButton, VmIconButton,
    VmInput,
    ListState,
    PageProblem,
    SearchField,
    ScorePicker,
  ],
  viewProviders: [provideIcons({ lucidePrinter, lucideChevronLeft, lucidePlus, lucideTrash2, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './edit-folder-page.html',
})
export class EditFolderPage {
  private readonly printer = inject(PrintLauncher);
  private readonly pageName = usePageName(() => selectOr(this.details, (v) => v.name, null));
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);

  readonly folderId = input.required<string>();

  protected readonly foldersPath = APP_ROUTES.library.folders;
  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly numberMax = FOLDER_NUMBER_MAX;
  protected readonly suffixLength = FOLDER_NUMBER_SUFFIX_LENGTH;
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly adding = signal(false);
  protected readonly nameError = signal<string | null>(null);
  protected readonly numberErrors = signal<Record<string, string>>({});

  protected readonly details = rxResource({
    params: () => this.folderId(),
    stream: ({ params }) => this.api.get(apiUrl('folders', 'folderDetails', { folderId: params }), folderDetailsResponseSchema),
  });
  protected readonly ensembleId = computed(() => selectOr(this.details, (v) => v.ensemble.id, undefined));
  protected readonly canEdit = computed(() => this.session.can('folder.edit', this.ensembleId()));
  protected readonly canDelete = computed(() => this.session.can('folder.delete', this.ensembleId()));

  protected readonly list = cursorList({
    params: () => ({ folderId: this.folderId(), q: this.query().trim() || undefined }),
    fetch: (p, cursor) =>
      this.api.get(apiUrl('folders', 'folderEntries', { folderId: p.folderId }), folderEntriesResponseSchema, { cursor, q: p.q }),
  });

  protected readonly candidates = computed(() => {
    const folderId = this.folderId();
    return (q: string): Observable<CandidatePage> =>
      this.api.get(apiUrl('folders', 'scoreCandidates', { folderId }), folderScoreCandidatesResponseSchema, { q });
  });

  protected scoreLink(entry: FolderEntry): string {
    return appPath(APP_ROUTES.library.score, { scoreId: entry.scoreId });
  }

  protected visibilityLabel(): string {
    return this.transloco.translate('library.common.showInMyArea');
  }

  protected async rename(name: string): Promise<void> {
    const current = selectOr(this.details, (v) => v.name, '');
    this.nameError.set(name.trim() ? null : 'validation.required');
    if (!name.trim() || name.trim() === current) return;
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('folders', 'renameFolder', { folderId: this.folderId() }), { name: name.trim() }),
      { success: { key: 'library.common.savedName' } },
    );
    if (done) this.details.reload();
  }

  protected async setVisibility(show: boolean): Promise<void> {
    const done = await this.actions.runOnce(() =>
      this.api.postVoid(apiUrl('folders', 'setVisibility', { folderId: this.folderId() }), { showInMyArea: show }),
    );
    if (done) this.details.reload();
  }

  protected saveNumber(entry: FolderEntry, event: Event): void {
    const row = (event.target as HTMLElement).closest('[data-number-row]');
    const number = row?.querySelector<HTMLInputElement>('[data-number]')?.value ?? entry.number;
    const suffix = row?.querySelector<HTMLInputElement>('[data-number-suffix]')?.value ?? entry.numberSuffix ?? '';
    void this.setNumber(entry, number, suffix);
  }

  protected async setNumber(entry: FolderEntry, value: string, suffixValue: string): Promise<void> {
    const number = value.trim();
    const numberSuffix = suffixValue.trim() || null;
    if (number === entry.number && numberSuffix === entry.numberSuffix) return;
    if (!number) {
      this.numberErrors.update((e) => ({ ...e, [entry.scoreId]: 'library.folder.numberRequired' }));
      return;
    }
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('folders', 'setScoreNumber', { folderId: this.folderId() }), { scoreId: entry.scoreId, number, numberSuffix }),
      {
        onProblem: (problem) => {
          this.numberErrors.update((e) => ({ ...e, [entry.scoreId]: problemKey(problem) }));
          return true;
        },
      },
    );
    if (done) {
      this.numberErrors.update((errors) => {
        const next = { ...errors };
        delete next[entry.scoreId];
        return next;
      });
      this.list.reload();
    }
  }

  protected readonly add = async (picked: PickedScore): Promise<boolean> => {
    const done = await this.actions.runOnce(
      () =>
        this.api.postVoid(apiUrl('folders', 'addScore', { folderId: this.folderId() }), { scoreId: picked.score.id, number: picked.number }),
      { success: { key: 'library.folder.added', params: { title: picked.score.title, number: picked.number } } },
    );
    if (!done) return false;
    this.list.reload();
    this.details.reload();
    return true;
  };

  protected async remove(entry: FolderEntry): Promise<void> {
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('folders', 'removeScore', { folderId: this.folderId() }), { scoreId: entry.scoreId }),
      { success: { key: 'library.folder.removed', params: { title: entry.title } } },
    );
    if (done) {
      this.list.reload();
      this.details.reload();
    }
  }

  protected async deleteFolder(): Promise<void> {
    const name = selectOr(this.details, (v) => v.name, '');
    const done = await this.confirm.confirmedDelete('library.folders.deleteTitle', 'library.folders.deleteText', { name }, () => this.api.postVoid(apiUrl('folders', 'deleteFolder', { folderId: this.folderId() })), {
      success: { key: 'library.folders.deleted', params: { name } },
    });
    if (done) void this.router.navigateByUrl(this.foldersPath);
  }

  protected print(): void {
    this.printer.open({ preselect: 'none', scope: 'folder', id: this.folderId(), title: selectOr(this.details, (v) => v.name, '') });
  }
}

export function problemKey(problem: unknown): string {
  const code = (problem as { code?: string } | null)?.code;
  if (code === 'conflict' || code === 'name-taken') return 'library.folder.numberTaken';
  if (code === 'validation-failed') return 'library.folder.numberInvalid';
  return code ? `errors.${code}` : 'errors.unknown';
}
