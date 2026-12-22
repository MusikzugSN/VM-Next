import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert } from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  IMPORT_LIMITS,
  IMPORT_MODES,
  importHistoryResponseSchema,
  importMappingResponseSchema,
  importPreviewResponseSchema,
  importResultResponseSchema,
  importUploadResponseSchema,
  issueBatchResponseSchema,
  type ImportMappingResponse,
  type ImportMode,
  type ImportPreviewResponse,
  type ImportResultResponse,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmTable } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { isApiProblem } from '../../../core/api/api-problem';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { readCsvFile, type CsvTable } from '../../../shared/csv/csv';
import { importFileProblem, importUploadBody, withoutLongCells, type IgnoredCell, type ImportFileProblem } from './import-file';
import { ImportBlockersDialog } from './import-blockers-dialog';
import { ImportMapping } from './import-mapping';
import { ImportPreview } from './import-preview';
import { BackLink } from '../../../shared/ui/back-link';

type Step = 'start' | 'mapping' | 'preview' | 'done';

export function targetNamesOf(targets: ImportMappingResponse['targets']): Record<string, string> {
  return Object.fromEntries(targets.filter((t) => t.kind === 'consent' || t.kind === 'custom').map((t) => [t.key, t.label ?? '']));
}

@Component({
  selector: 'vm-import-page',
  imports: [BackLink, TranslocoPipe, DatePipe, RouterLink, NgIcon, VmBadge, VmButton, VmCard, VmTable, PluralPipe, ImportBlockersDialog, ImportMapping, ImportPreview],
  viewProviders: [provideIcons({ lucideCircleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-page.html',
})
export class ImportPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);

  readonly run = input<string>();

  protected readonly path = APP_ROUTES.members.import;
  protected readonly membersPath = APP_ROUTES.members.root;
  protected readonly limits = IMPORT_LIMITS;
  protected readonly canWrite = computed(() => this.session.can('member.write'));
  protected readonly modes = computed(() => IMPORT_MODES.filter((mode) => this.session.can(mode === 'create' ? 'member.create' : 'member.write')));
  protected readonly mode = linkedSignal<ImportMode>(() => this.modes()[0] ?? 'create');
  protected readonly fileName = signal<string | null>(null);
  protected readonly parsed = signal<CsvTable | null>(null);
  protected readonly table = signal<CsvTable | null>(null);
  protected readonly ignored = signal<IgnoredCell[]>([]);
  protected readonly ignoredShown = 5;
  protected readonly fileProblem = signal<ImportFileProblem | 'read' | null>(null);
  protected readonly busy = signal(false);
  protected readonly step = signal<Step>('start');
  protected readonly mapping = signal<ImportMappingResponse | null>(null);
  protected readonly preview = signal<ImportPreviewResponse | null>(null);
  protected readonly result = signal<ImportResultResponse | null>(null);
  protected readonly blockedRun = signal<string | null>(null);
  protected readonly blockersOpen = signal(false);
  protected readonly history = rxResource({ stream: () => this.api.get(apiUrl('memberImport', 'history'), importHistoryResponseSchema) });
  protected readonly createdMapping = signal<ImportMappingResponse | null>(null);
  protected readonly targetNames = computed(() => targetNamesOf((this.createdMapping() ?? this.mapping())?.targets ?? []));

  constructor() {
    effect(() => {
      const run = this.run();
      untracked(() => (run ? void this.open(run) : this.reset()));
    });
  }

  protected batchUrl(id: string): string {
    return apiUrl('forms', 'batchPdf', { batchId: id });
  }

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.clearFile();
    this.fileName.set(file.name);
    try {
      const { table, ignored } = withoutLongCells(await readCsvFile(file));
      this.parsed.set(table);
      this.ignored.set(ignored);
      const problem = importFileProblem(table);
      if (problem) this.fileProblem.set(problem);
      else this.table.set(table);
    } catch {
      this.fileProblem.set('read');
    }
  }

  protected async upload(): Promise<void> {
    const table = this.table();
    const fileName = this.fileName();
    if (!table || !fileName || this.busy()) return;
    const done = await this.actions.run(() => firstValueFrom(this.api.post(apiUrl('memberImport', 'upload'), importUploadBody(this.mode(), fileName, table), importUploadResponseSchema)), { busy: this.busy });
    if (done) void this.router.navigate([this.path], { queryParams: { run: done.value.runId } });
  }

  protected checked(preview: ImportPreviewResponse): void {
    this.preview.set(preview);
    this.step.set('preview');
  }

  protected async backToMapping(): Promise<void> {
    const run = this.run();
    if (!run) return;
    await this.loadMapping(run);
    this.step.set('mapping');
  }

  protected async committed(): Promise<void> {
    const run = this.run();
    if (run) await this.loadResult(run);
    this.history.reload();
  }

  protected showBlockers(runId: string): void {
    this.blockedRun.set(runId);
    this.blockersOpen.set(true);
  }

  protected async issueForms(): Promise<void> {
    const run = this.run();
    if (!run) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('forms', 'issueBatch'), { kind: 'import', importRunId: run }, issueBatchResponseSchema), {
      busy: this.busy,
      success: { key: 'members.import.done.formsIssued' },
    });
    if (done) await this.loadResult(run);
  }

  protected async rollback(id: string, fileName: string): Promise<void> {
    if (!(await this.confirm.confirm('members.import.history.rollbackTitle', 'members.import.history.rollbackText', { file: fileName }, 'members.import.history.rollback'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('memberImport', 'rollback', { runId: id }), {}), {
      success: { key: 'members.import.history.rolledBack' },
      onProblem: (problem) => {
        if (!isApiProblem(problem) || problem.code !== 'import-rollback-blocked') return false;
        this.showBlockers(id);
        this.history.reload();
        return true;
      },
    });
    if (!done) return;
    this.history.reload();
    if (this.run() === id) await this.loadResult(id);
  }

  private reset(): void {
    this.step.set('start');
    this.mapping.set(null);
    this.createdMapping.set(null);
    this.preview.set(null);
    this.result.set(null);
    this.clearFile();
  }

  private clearFile(): void {
    this.fileName.set(null);
    this.parsed.set(null);
    this.table.set(null);
    this.ignored.set([]);
    this.fileProblem.set(null);
  }

  private async open(run: string): Promise<void> {
    this.preview.set(null);
    this.result.set(null);
    const mapping = await this.loadMapping(run);
    if (this.run() !== run) return;
    if (!mapping) this.step.set('start');
    else if (mapping.state === 'uploaded') this.step.set('mapping');
    else if (mapping.state === 'validated') await this.loadPreview(run);
    else await this.loadResult(run);
  }

  private async loadPreview(run: string): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.get(apiUrl('memberImport', 'preview', { runId: run }), importPreviewResponseSchema));
    if (done && this.run() === run) this.checked(done.value);
  }

  private async loadResult(run: string): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.get(apiUrl('memberImport', 'result', { runId: run }), importResultResponseSchema));
    if (!done || this.run() !== run) return;
    this.result.set(done.value);
    this.step.set('done');
  }

  private async loadMapping(run: string): Promise<ImportMappingResponse | null> {
    const done = await this.actions.runOnce(() => this.api.get(apiUrl('memberImport', 'mapping', { runId: run }), importMappingResponseSchema));
    if (!done || this.run() !== run) return null;
    this.createdMapping.set(null);
    this.mapping.set(done.value);
    return done.value;
  }
}
