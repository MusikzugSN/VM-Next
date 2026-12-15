import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDown,
  lucideArrowUp,
  lucideChevronsUpDown,
  lucideColumns3,
  lucideDownload,
  lucideEllipsis,
  lucideFileSpreadsheet,
  lucideFolderOpen,
  lucideFolderPlus,
  lucidePlus,
  lucidePrinter,
  lucideSlidersHorizontal,
  lucideX,
  lucideUpload,
} from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  scoreTableResponseSchema,
  type FieldDefinition,
  type ScoreColumn,
  type ScoreTableRow,
} from '@vm-web/shared';
import { map, tap } from 'rxjs';

import { VmBadgeCount, VmButton, VmCard, VmCheckbox, VmIconButton, VmMenuImports, VmTable } from '@vm-web/ui';

import { ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { withQuery } from '../../../core/api/urls';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ViewportService } from '../../../core/layout/viewport';
import { debounced } from '../../../core/util/debounced';
import { SearchField } from '../../../shared/ui/search-field';
import { ListState } from '../../../shared/ui/list-state';
import { LibraryOptions } from '../library-options';
import { CompletenessBadge } from '../ui/completeness-badge';
import { FieldValue } from '../ui/field-value';
import { ScoreFilterDialog, type ScoreFilterResult } from './score-filter-dialog';
import {
  activeFilterCount,
  describeFilter,
  fieldColumn,
  formatDuration,
  parseScoreQuery,
  readHiddenColumns,
  selectionInListOrder,
  scoreQueryParams,
  scoreTableQuery,
  type ScoreQueryState,
} from './score-query';
import { onUploadCompleted } from '../../../core/actions/on-upload';
import { PrintLauncher, UploadLauncher } from '../../../core/actions/pending-features';
import { SelectionBar } from '../../../shared/ui/selection-bar';
import { AssignFoldersDialog } from '../ui/assign-folders-dialog';
import { ignoreStorageErrors } from '../../../core/util/stored';

const HIDDEN_COLUMNS_KEY = 'vmweb.scoreTable.hiddenColumns.v2';

interface FilterChip {
  key: string;
  text: string;
  index?: number;
}

interface Column {
  id: ScoreColumn | 'folders';
  labelKey?: string;
  label?: string;
  field?: FieldDefinition;
  sortable: boolean;
}

@Component({
  selector: 'vm-library-scores-page',
  imports: [VmTable, VmBadgeCount, VmCheckbox, VmCard, NgTemplateOutlet,
    RouterLink,
    NgIcon,
    TranslocoPipe,
    PluralPipe,
    VmButton, VmIconButton,
    VmMenuImports,
    SearchField,
    ListState,
    CompletenessBadge,
    FieldValue,
    ScoreFilterDialog,
    SelectionBar,
    AssignFoldersDialog,
  ],
  viewProviders: [
    provideIcons({
      lucidePlus,
      lucideDownload,
      lucideFileSpreadsheet,
      lucideFolderOpen,
      lucideFolderPlus,
      lucideSlidersHorizontal,
      lucideColumns3,
      lucideX,
      lucideEllipsis,
      lucideArrowUp,
      lucideArrowDown,
      lucideChevronsUpDown,
      lucidePrinter,
      lucideUpload,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scores-page.html',
})
export class ScoresPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(SessionStore);
  private readonly confirm = inject(ConfirmService);
  private readonly transloco = inject(TranslocoService);
  protected readonly options = inject(LibraryOptions);
  protected readonly viewport = inject(ViewportService);

  protected readonly newScorePath = APP_ROUTES.library.newScore;
  protected readonly canCreate = computed(() => this.session.can('score.create'));
  protected readonly importPath = APP_ROUTES.library.importScores;
  protected readonly canImport = computed(() => this.session.can('score.create') && this.session.can('score.edit'));
  protected readonly canDelete = computed(() => this.session.can('score.delete'));
  protected readonly canUpload = computed(() => this.session.can('sheet.upload'));
  protected readonly filterOpen = signal(false);

  protected readonly state = toSignal(this.route.queryParams.pipe(map(parseScoreQuery)), {
    initialValue: parseScoreQuery(this.route.snapshot.queryParams),
  });
  protected readonly search = signal(this.state().q);
  private readonly searchDebounced = debounced(this.search);

  protected readonly hidden = signal<ReadonlySet<string>>(readHidden());
  protected readonly allColumns = computed<Column[]>(() => [
    { id: 'title', labelKey: 'library.fields.title', sortable: true },
    { id: 'composer', labelKey: 'library.fields.composer', sortable: true },
    { id: 'arranger', labelKey: 'library.fields.arranger', sortable: true },
    { id: 'folders', labelKey: 'library.score.inFolders', sortable: false },
    { id: 'publisher', labelKey: 'library.fields.publisher', sortable: true },
    { id: 'publisherNumber', labelKey: 'library.fields.publisherNumber', sortable: true },
    { id: 'durationSeconds', labelKey: 'library.fields.duration', sortable: true },
    ...this.options.fields().map((field) => ({ id: fieldColumn(field), label: field.name, field, sortable: true })),
    { id: 'completeness', labelKey: 'library.fields.completeness', sortable: true },
  ]);
  protected readonly columns = computed(() => this.allColumns().filter((c) => c.id === 'title' || !this.hidden().has(c.id)));

  protected readonly list = cursorList({
    params: () => this.state(),
    fetch: (state, cursor) =>
      this.api
        .get(apiUrl('scores', 'scoreTable'), scoreTableResponseSchema, { ...scoreTableQuery(state), cursor })
        .pipe(tap((page) => this.meta.set({ total: page.totalCount, ensemble: page.completenessEnsemble?.name ?? null }))),
  });
  protected readonly meta = signal<{ total: number; ensemble: string | null } | null>(null);

  protected readonly filterCount = computed(() => activeFilterCount(this.state()));
  protected readonly chips = computed(() => {
    const state = this.state();
    const labels = {
      composer: this.transloco.translate('library.fields.composer'),
      publisher: this.transloco.translate('library.fields.publisher'),
      yes: this.transloco.translate('library.filter.yes'),
      no: this.transloco.translate('library.filter.no'),
    };
    const chips: FilterChip[] = [];
    const tag = state.tagId ? this.options.tags().find((t) => t.id === state.tagId) : null;
    if (tag) chips.push({ key: 'tag', text: tag.name });
    if (state.folderId) {
      const folder = this.options.folders().find((f) => f.id === state.folderId);
      chips.push({ key: 'folder', text: folder?.name ?? this.transloco.translate('library.filter.folder') });
    }
    state.filters.forEach((filter, index) => chips.push({ key: `f${index}`, text: describeFilter(filter, this.options.fields(), labels), index }));
    return chips;
  });
  protected readonly exportUrl = computed(() => withQuery(apiUrl('scores', 'scoreTableExport'), scoreTableQuery(this.state())));

  constructor() {
    effect(() => {
      const q = this.searchDebounced();
      if (q !== untracked(this.state).q) this.navigate({ ...untracked(this.state), q }, true);
    });
    onUploadCompleted(() => this.list.reload());
  }

  protected upload(): void {
    this.uploads.open();
  }

  private readonly printer = inject(PrintLauncher);
  private readonly uploads = inject(UploadLauncher);

  protected readonly selected = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly emptySelection: ReadonlyMap<string, string> = new Map();
  protected readonly assignOpen = signal(false);
  protected readonly canAssign = computed(() => this.session.can('folder.edit'));
  protected readonly selectedScores = computed(() => selectionInListOrder(this.list.items(), this.selected()));
  protected readonly allSelected = computed(() => {
    const items = this.list.items();
    return items.length > 0 && items.every((row) => this.selected().has(row.id));
  });

  protected toggle(row: ScoreTableRow): void {
    this.selected.update((current) => {
      const next = new Map(current);
      if (next.has(row.id)) next.delete(row.id);
      else next.set(row.id, row.title);
      return next;
    });
  }

  protected toggleAll(): void {
    this.selected.set(this.allSelected() ? new Map() : new Map(this.list.items().map((row) => [row.id, row.title])));
  }

  protected assigned(): void {
    this.selected.set(this.emptySelection);
    this.list.reload();
  }

  protected printSelection(): void {
    const scoreIds = this.selectedScores().map((s) => s.id);
    this.printer.open({ preselect: 'none', scope: 'selection', id: '', title: this.transloco.translate('common.selection.title'), scoreIds });
  }

  protected link(row: ScoreTableRow): string {
    return appPath(APP_ROUTES.library.score, { scoreId: row.id });
  }

  protected sortBy(column: Column): void {
    if (!column.sortable || column.id === 'folders') return;
    const state = this.state();
    const dir = state.sort === column.id && state.dir === 'asc' ? 'desc' : 'asc';
    this.navigate({ ...state, sort: column.id, dir });
  }

  protected ariaSort(column: Column): 'ascending' | 'descending' | null {
    const state = this.state();
    if (!column.sortable || state.sort !== column.id) return null;
    return state.dir === 'asc' ? 'ascending' : 'descending';
  }

  protected applyFilter(result: ScoreFilterResult): void {
    this.navigate({ ...this.state(), ...result });
  }

  protected removeChip(chip: FilterChip): void {
    const state = this.state();
    if (chip.key === 'tag') this.navigate({ ...state, tagId: null });
    else if (chip.key === 'folder') this.navigate({ ...state, folderId: null });
    else this.navigate({ ...state, filters: state.filters.filter((_, i) => i !== chip.index) });
  }

  protected resetFilters(): void {
    this.navigate({ ...this.state(), tagId: null, folderId: null, filters: [] });
  }

  protected toggleColumn(id: string, visible: boolean): void {
    this.hidden.update((current) => {
      const next = new Set(current);
      if (visible) next.delete(id);
      else next.add(id);
      writeHidden(next);
      return next;
    });
  }

  protected isVisible(id: string): boolean {
    return !this.hidden().has(id);
  }

  protected duration(row: ScoreTableRow): string {
    return formatDuration(row.durationSeconds);
  }

  protected async remove(row: ScoreTableRow): Promise<void> {
    const done = await this.confirm.confirmedDelete('library.scores.deleteTitle', 'library.scores.deleteText', { title: row.title }, () => this.api.postVoid(apiUrl('scores', 'deleteScore', { scoreId: row.id })), {
      success: { key: 'library.scores.deleted', params: { title: row.title } },
    });
    if (done) this.list.reload();
  }

  private navigate(state: ScoreQueryState, replaceUrl = false): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: scoreQueryParams(state), replaceUrl });
  }

}

function readHidden(): Set<string> {
  try {
    return readHiddenColumns(localStorage.getItem(HIDDEN_COLUMNS_KEY));
  } catch {
    return readHiddenColumns(null);
  }
}

function writeHidden(hidden: ReadonlySet<string>): void {
  ignoreStorageErrors(() => localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hidden])));
}
