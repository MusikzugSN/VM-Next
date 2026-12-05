import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFileSpreadsheet } from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  CONSENT_TARGET_PREFIX,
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
import { isApiProblem } from '../../../core/api/api-problem';
import { ImportMapping } from './import-mapping';
import { ImportPreview } from './import-preview';

type Step = 'start' | 'mapping' | 'preview' | 'done';

@Component({
  selector: 'vm-import-page',
  imports: [TranslocoPipe, DatePipe, RouterLink, NgIcon, VmBadge, VmButton, VmCard, VmTable, ImportMapping, ImportPreview],
  viewProviders: [provideIcons({ lucideFileSpreadsheet })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-page.html',
})
export class ImportPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);

  readonly run = input<string>();

  protected readonly path = APP_ROUTES.members.import;
  protected readonly membersPath = APP_ROUTES.members.root;
  protected readonly templateUrl = apiUrl('memberImport', 'template');
  protected readonly maxMb = IMPORT_LIMITS.fileBytes / 1024 / 1024;
  protected readonly maxRows = IMPORT_LIMITS.rows;
  protected readonly modes = IMPORT_MODES;
  protected readonly mode = signal<ImportMode>('create');
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly step = signal<Step>('start');
  protected readonly mapping = signal<ImportMappingResponse | null>(null);
  protected readonly preview = signal<ImportPreviewResponse | null>(null);
  protected readonly result = signal<ImportCommitResponse | null>(null);
  protected readonly batchId = signal<string | null>(null);
  protected readonly history = rxResource({ stream: () => this.api.get(apiUrl('memberImport', 'history'), importHistoryResponseSchema) });
  protected readonly consentNames = computed(() =>
    Object.fromEntries((this.mapping()?.targets ?? []).filter((t) => t.kind === 'consent').map((t) => [t.key.slice(CONSENT_TARGET_PREFIX.length), t.label ?? ''])),
  );

  constructor() {
    effect(() => {
      const run = this.run();
      untracked(() => (run ? void this.open(run) : this.reset()));
    });
  }

  protected batchUrl(id: string): string {
    return apiUrl('forms', 'batchPdf', { batchId: id });
  }

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
    input.value = '';
  }

  protected async upload(): Promise<void> {
    const file = this.file();
    if (!file || this.busy()) return;
    const form = new FormData();
    form.append('file', file, file.name);
    const done = await this.actions.run(() => firstValueFrom(this.api.uploadWithProgress(`${apiUrl('memberImport', 'upload')}?mode=${this.mode()}`, form, importUploadResponseSchema, () => undefined)), { busy: this.busy });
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
    this.preview.set(null);
    this.result.set(null);
    this.batchId.set(null);
    this.file.set(null);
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
    if (done) this.mapping.set(done.value);
  }
}
