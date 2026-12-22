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
  importUploadResponseSchema,
  issueBatchResponseSchema,
  type ImportCommitResponse,
  type ImportMappingResponse,
  type ImportMode,
  type ImportPreviewResponse,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmTable } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { isApiProblem } from '../../../core/api/api-problem';
import { readCsvFile, type CsvTable } from '../../../shared/csv/csv';
import { importFileProblem, importUploadBody, withoutLongCells, type IgnoredCell, type ImportFileProblem } from './import-file';
import { ImportMapping } from './import-mapping';
import { ImportPreview } from './import-preview';
import { BackLink } from '../../../shared/ui/back-link';

type Step = 'start' | 'mapping' | 'preview' | 'done';

export function targetNamesOf(targets: ImportMappingResponse['targets']): Record<string, string> {
  return Object.fromEntries(targets.filter((t) => t.kind === 'consent' || t.kind === 'custom').map((t) => [t.key, t.label ?? '']));
}

@Component({
  selector: 'vm-import-page',
  imports: [BackLink, TranslocoPipe, DatePipe, RouterLink, NgIcon, VmBadge, VmButton, VmCard, VmTable, ImportMapping, ImportPreview],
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
  protected readonly result = signal<ImportCommitResponse | null>(null);
  protected readonly batchId = signal<string | null>(null);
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

  protected committed(result: ImportCommitResponse): void {
    this.result.set(result);
    this.step.set('done');
    this.history.reload();
  }

  protected async issueForms(): Promise<void> {
    const run = this.run();
    if (!run) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('forms', 'issueBatch'), { kind: 'import', importRunId: run }, issueBatchResponseSchema), {
      busy: this.busy,
      success: { key: 'members.import.done.formsIssued' },
    });
    if (done) this.batchId.set(done.value.batchId);
  }

  protected async rollback(id: string, fileName: string): Promise<void> {
    if (!(await this.confirm.confirm('members.import.history.rollbackTitle', 'members.import.history.rollbackText', { file: fileName }, 'members.import.history.rollback'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('memberImport', 'rollback', { runId: id }), {}), { success: { key: 'members.import.history.rolledBack' } });
    if (done) this.history.reload();
  }

  private reset(): void {
    this.step.set('start');
    this.mapping.set(null);
    this.createdMapping.set(null);
    this.preview.set(null);
    this.result.set(null);
    this.batchId.set(null);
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
    const preview = await firstValueFrom(this.api.get(apiUrl('memberImport', 'preview', { runId: run }), importPreviewResponseSchema)).catch((error: unknown) => error);
    await this.loadMapping(run);
    if (isApiProblem(preview)) {
      this.step.set(preview.code === 'import-not-ready' ? 'mapping' : 'start');
      return;
    }
    const p = preview as ImportPreviewResponse;
    this.preview.set(p);
    this.step.set(p.state === 'validated' ? 'preview' : 'start');
  }

  private async loadMapping(run: string): Promise<void> {
    const done = await this.actions.run(() => firstValueFrom(this.api.get(apiUrl('memberImport', 'mapping', { runId: run }), importMappingResponseSchema)));
    if (!done) return;
    this.createdMapping.set(null);
    this.mapping.set(done.value);
  }
}
