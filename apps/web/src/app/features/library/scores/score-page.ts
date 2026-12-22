import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFolderOpen } from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  scoreCompletenessResponseSchema,
  scoreDetailsResponseSchema,
  scoreFoldersResponseSchema,
  scoreSheetsResponseSchema,
  voiceOptionsResponseSchema,
  type ScoreCompletenessResponse,
  type ScoreDetailsResponse,
  type ScoreSheetsResponse,
} from '@vm-web/shared';

import { VmButton, VmCard, VmDialogImports, VmSelect, VmTable } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { focusFirstInvalid } from '../../../core/util/focus-invalid';
import { onUploadCompleted } from '../../../core/actions/on-upload';
import { UploadLauncher } from '../../../core/actions/pending-features';
import { ApiClient } from '../../../core/api/api-client';
import { withQuery } from '../../../core/api/urls';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { PdfViewer } from '../../../shared/ui/pdf-viewer';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { PageProblem } from '../../../shared/ui/page-problem';
import { LibraryOptions } from '../library-options';
import { CompletenessBadge } from '../ui/completeness-badge';
import { SheetActions } from './sheet-actions';
import { ScoreForm } from './score-form';
import { buildScoreBody, scoreFormFromDetails, withCurrentFields, type ScoreFormErrors, type ScoreFormInput } from './score-form-model';
import { formatDuration } from './score-query';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';
import { usePageName } from '../../../core/layout/page';
import { PrintLauncher } from '../../../core/actions/pending-features';
import { selectOr } from '../../../core/util/resource-value';

export type ScoreTab = 'details' | 'voices' | 'folders';

export function groupCompleteness(
  completeness: ScoreCompletenessResponse,
  instruments: ReadonlyMap<string, string>,
): { instrumentId: string; name: string; present: number; voices: ScoreCompletenessResponse['voices'] }[] {
  const groups: { instrumentId: string; name: string; present: number; voices: ScoreCompletenessResponse['voices'] }[] = [];
  for (const entry of completeness.voices) {
    const id = entry.voice.instrumentId;
    let group = groups.find((g) => g.instrumentId === id);
    if (!group) {
      group = { instrumentId: id, name: instruments.get(id) ?? '', present: 0, voices: [] };
      groups.push(group);
    }
    group.voices.push(entry);
    if (entry.status === 'present') group.present++;
  }
  return groups;
}

type ScoreSheet = ScoreSheetsResponse['items'][number];

export function sheetsOutsideLineup(
  sheets: readonly ScoreSheet[],
  completeness: Pick<ScoreCompletenessResponse, 'voices'>,
  instruments: ReadonlyMap<string, string>,
): { instrumentId: string; name: string; sheets: ScoreSheet[] }[] {
  const inLineup = new Set(completeness.voices.map((entry) => entry.voice.id));
  const groups = new Map<string, { instrumentId: string; name: string; sheets: ScoreSheet[] }>();
  for (const sheet of sheets) {
    if (inLineup.has(sheet.voice.id)) continue;
    const instrumentId = sheet.voice.instrumentId;
    const group = groups.get(instrumentId) ?? { instrumentId, name: instruments.get(instrumentId) ?? '', sheets: [] };
    group.sheets.push(sheet);
    groups.set(instrumentId, group);
  }
  return [...groups.values()];
}

@Component({
  selector: 'vm-library-score-page',
  imports: [VmTable, VmCard, TreeLabelPipe, 
    RouterLink,
    NgIcon,
    TranslocoPipe,
    PluralPipe,
    VmButton,
    SheetActions,
    VmDialogImports,
    VmSelect,
    PdfViewer,
    StatusBadge,
    PageProblem,
    CompletenessBadge,
    ScoreForm,
  ],
  viewProviders: [provideIcons({ lucideFolderOpen })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './score-page.html',
})
export class LibraryScorePage {
  private readonly printer = inject(PrintLauncher);
  private readonly pageName = usePageName(() => selectOr(this.details, (v) => v.title, null));
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly uploads = inject(UploadLauncher);
  protected readonly options = inject(LibraryOptions);

  readonly scoreId = input.required<string>();
  readonly tab = input<string>();
  readonly ensembleId = input<string>();

  protected readonly scoresPath = APP_ROUTES.library.scores;
  protected readonly scorePath = computed(() => appPath(APP_ROUTES.library.score, { scoreId: this.scoreId() }));
  protected readonly reviewPath = APP_ROUTES.library.review;
  protected readonly current = computed<ScoreTab>(() => (this.tab() === 'voices' || this.tab() === 'folders' ? this.tab() as ScoreTab : 'details'));
  protected readonly tabs: { id: ScoreTab; labelKey: string }[] = [
    { id: 'details', labelKey: 'library.score.tabDetails' },
    { id: 'voices', labelKey: 'library.score.tabVoices' },
    { id: 'folders', labelKey: 'library.score.tabFolders' },
  ];
  protected readonly canEdit = computed(() => this.session.can('score.edit'));
  protected readonly canDelete = computed(() => this.session.can('score.delete'));
  protected readonly canUpload = computed(() => this.session.can('sheet.upload'));

  protected readonly details = rxResource({
    params: () => this.scoreId(),
    stream: ({ params }) => this.api.get(apiUrl('scores', 'scoreDetails', { scoreId: params }), scoreDetailsResponseSchema),
  });
  protected readonly folders = rxResource({
    params: () => this.scoreId(),
    stream: ({ params }) => this.api.get(apiUrl('scores', 'scoreFolders', { scoreId: params }), scoreFoldersResponseSchema),
  });
  protected readonly completeness = rxResource({
    params: () => (this.current() === 'voices' ? { scoreId: this.scoreId(), ensembleId: this.ensembleId() } : undefined),
    stream: ({ params }) =>
      this.api.get(apiUrl('scores', 'scoreCompleteness', { scoreId: params.scoreId }), scoreCompletenessResponseSchema, {
        ensembleId: params.ensembleId,
      }),
  });
  protected readonly sheets = rxResource({
    params: () => (this.current() === 'voices' ? this.scoreId() : undefined),
    stream: ({ params }) => this.api.get(apiUrl('scores', 'scoreSheets', { scoreId: params }), scoreSheetsResponseSchema),
  });
  private readonly voiceOptions = rxResource({
    params: () => (this.current() === 'voices' ? true : undefined),
    stream: () => this.api.get(apiUrl('me', 'voiceOptions'), voiceOptionsResponseSchema),
  });

  private readonly instrumentNames = computed(() => new Map(selectOr(this.voiceOptions, (v) => v.groups, []).map((g) => [g.instrument.id, g.instrument.name] as const)));
  protected readonly groups = computed(() => {
    if (!this.completeness.hasValue()) return [];
    return groupCompleteness(this.completeness.value(), this.instrumentNames());
  });
  protected readonly outsideLineup = computed(() => {
    if (!this.completeness.hasValue()) return [];
    return sheetsOutsideLineup(selectOr(this.sheets, (v) => v.items, []), this.completeness.value(), this.instrumentNames());
  });
  protected readonly voicesPath = APP_ROUTES.library.voices;
  protected readonly sheetPages = computed(
    () => new Map((selectOr(this.sheets, (v) => v.items, [])).map((s) => [s.sheetId, s] as const)),
  );

  protected readonly form = signal<ScoreFormInput | null>(null);
  private filledFrom: ScoreDetailsResponse | null = null;
  protected readonly errors = signal<ScoreFormErrors>({});
  private readonly submitted = signal(false);
  private readonly focusInvalid = focusFirstInvalid();
  protected readonly saving = signal(false);
  protected readonly preview = signal<{ sheetId: string; title: string } | null>(null);
  protected readonly previewOpen = signal(false);

  constructor() {
    effect(() => {
      const input = this.form();
      if (input && untracked(this.submitted)) this.errors.set(buildScoreBody(input, untracked(this.options.fields)).errors);
    });
    onUploadCompleted(() => {
      this.completeness.reload();
      this.sheets.reload();
    });
    effect(() => {
      if (!this.details.hasValue() || !this.options.fieldsLoaded()) return;
      const details = this.details.value();
      const fields = this.options.fields();
      untracked(() => {
        const current = this.filledFrom === details ? this.form() : null;
        this.form.set(current ? withCurrentFields(current, details, fields) : scoreFormFromDetails(details, fields));
        this.filledFrom = details;
      });
    });
  }

  protected subtitle(): string {
    if (!this.details.hasValue()) return '';
    const d = this.details.value();
    return [d.composer, d.publisher, formatDuration(d.durationSeconds)].filter(Boolean).join(' · ');
  }

  protected folderLink(id: string): string {
    return appPath(APP_ROUTES.library.folder, { folderId: id });
  }

  protected lineupPath(ensembleId: string): string | null {
    const allowed = this.session.can('ensemble.print-setup', ensembleId) || this.session.can('ensemble.edit', ensembleId);
    return allowed ? appPath(APP_ROUTES.library.printSetupEnsemble, { ensembleId }) : null;
  }

  protected chooseEnsemble(ensembleId: string): void {
    void this.router.navigate([], { queryParams: { tab: 'voices', ensembleId: ensembleId || null }, queryParamsHandling: 'merge' });
  }

  protected upload(voiceId?: string): void {
    this.uploads.open({ scoreId: this.scoreId(), scoreTitle: selectOr(this.details, (v) => v.title, undefined), voiceId });
  }

  protected showSheet(sheetId: string, title: string): void {
    this.preview.set({ sheetId, title });
    this.previewOpen.set(true);
  }

  protected sheetUrl(sheetId: string): string {
    return withQuery(apiUrl('scores', 'sheetPdf', { sheetId }), { disposition: 'inline' });
  }

  protected async deleteSheet(sheetId: string, voiceName: string): Promise<void> {
    const done = await this.confirm.confirmedDelete('library.score.deleteSheetTitle', 'library.score.deleteSheetText', { voice: voiceName }, () => this.api.postVoid(apiUrl('scores', 'deleteSheet', { sheetId })), {
      success: { key: 'library.score.sheetDeleted', params: { voice: voiceName } },
    });
    if (done) {
      this.completeness.reload();
      this.sheets.reload();
    }
  }

  protected async save(): Promise<void> {
    const input = this.form();
    if (!input) return;
    const { body, errors } = buildScoreBody(input, this.options.fields());
    this.submitted.set(true);
    this.errors.set(errors);
    if (!body) {
      this.focusInvalid();
      return;
    }
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('scores', 'updateScoreDetails', { scoreId: this.scoreId() }), body),
      {
        busy: this.saving,
        success: { key: 'library.form.saved' },
        onProblem: fieldProblemHandler(this.errors, this.focusInvalid),
      },
    );
    if (!done) return;
    this.submitted.set(false);
    this.details.reload();
  }

  protected async remove(): Promise<void> {
    const title = selectOr(this.details, (v) => v.title, '');
    const done = await this.confirm.confirmedDelete('library.scores.deleteTitle', 'library.scores.deleteText', { title }, () => this.api.postVoid(apiUrl('scores', 'deleteScore', { scoreId: this.scoreId() })), {
      success: { key: 'library.scores.deleted', params: { title } },
    });
    if (done) void this.router.navigateByUrl(APP_ROUTES.library.scores);
  }

  protected print(): void {
    this.printer.open({ preselect: 'none', scope: 'score', id: this.scoreId(), title: selectOr(this.details, (v) => v.title, '') });
  }
}
