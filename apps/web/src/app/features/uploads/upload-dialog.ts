import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert, lucideFileText, lucideInfo, lucideTriangleAlert } from '@ng-icons/lucide';
import {
  apiUrl,
  occupiedVoicesResponseSchema,
  scoreSuggestionsResponseSchema,
  UPLOAD_FILE_FIELD,
  UPLOAD_MAX_FILES,
  UPLOAD_META_FIELD,
  uploadSheetsResponseSchema,
  type UploadImageMode,
  type UploadSheetsResponse,
  uploadOptionsResponseSchema,
  UPLOAD_IMAGE_MODES,
  voiceSuggestionsResponseSchema,
} from '@vm-web/shared';
import { firstValueFrom, fromEvent, takeUntil, throwIfEmpty } from 'rxjs';

import { VmButton, VmDialogImports, VmField, VmFieldLabel, VmIconButton, VmSelect, VmToastService } from '@vm-web/ui';

import { UploadLauncher } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { isApiProblem } from '../../core/api/api-problem';
import { SessionStore } from '../../core/auth/session.store';
import { PluralPipe, pluralKey } from '../../core/i18n/plural.pipe';
import { ReviewCountStore } from '../../core/review/review-count.store';
import { selectOr } from '../../core/util/resource-value';
import { ViewportService } from '../../core/layout/viewport';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { ScoreSearchSelect, type ChosenScore } from '../../shared/ui/score-search-select';
import { VoiceSelect } from '../../shared/ui/voice-select';
import { isAbort, ScanConverter } from './scan-convert/scan-converter';
import { UploadSplit, type SplitPart } from './upload-split';
import {
  addFiles,
  applyDefaults,
  batches,
  convertsOnUpload,
  fileNamesWithout,
  formatSize,
  replacesSheet,
  replaceWithParts,
  sendable,
  suggestScores,
  suggestVoices,
  takenVoices,
  uploadMeta,
  type UploadDefaults,
  type UploadItem,
} from './upload-model';

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

const NO_DEFAULTS: UploadDefaults = { scoreId: null, scoreTitle: null, voiceId: null };

const chosenScore = ({ scoreId, scoreTitle }: Pick<UploadDefaults, 'scoreId' | 'scoreTitle'>): ChosenScore | null =>
  scoreId && scoreTitle ? { id: scoreId, title: scoreTitle } : null;

@Component({
  selector: 'vm-upload-dialog',
  imports: [NgIcon, TranslocoPipe, PluralPipe, VmButton, VmIconButton, VmDialogImports, VmField, VmFieldLabel, VmSelect, ScoreSearchSelect, VoiceSelect, UploadSplit],
  viewProviders: [provideIcons({ lucideFileText, lucideInfo, lucideCircleAlert, lucideTriangleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './upload-dialog.html',
})
export class UploadDialog {
  private readonly api = inject(ApiClient);
  private readonly launcher = inject(UploadLauncher);
  private readonly session = inject(SessionStore);
  private readonly review = inject(ReviewCountStore);
  private readonly voices = inject(VoiceContextStore);
  private readonly sonner = inject(VmToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly converter = inject(ScanConverter);

  protected readonly maxFiles = UPLOAD_MAX_FILES;
  protected readonly open = signal(false);
  protected readonly items = signal<UploadItem[]>([]);
  protected readonly dragging = signal(false);
  protected readonly sending = signal(false);
  protected readonly progress = signal(0);
  protected readonly canApprove = computed(() => this.session.can('sheet.approve'));
  protected readonly imageModes = UPLOAD_IMAGE_MODES;
  protected readonly canConvert = computed(() => this.canApprove() && this.converter.supported());
  protected readonly imageMode = signal<UploadImageMode>('original');
  protected readonly converting = signal<{ name: string; page: number; total: number } | null>(null);
  private conversion: AbortController | null = null;
  private upload: AbortController | null = null;
  private readonly uploadOptions = rxResource({
    params: () => (this.open() && this.canConvert() ? true : undefined),
    stream: () => this.api.get(apiUrl('uploads', 'uploadOptions'), uploadOptionsResponseSchema),
  });
  protected readonly splitKey = signal<string | null>(null);
  protected readonly splitItem = computed(() => this.items().find((item) => item.key === this.splitKey()) ?? null);
  protected readonly defaults = signal<UploadDefaults>(NO_DEFAULTS);
  protected readonly defaultScore = computed(() => chosenScore(this.defaults()));
  protected readonly splitPreset = computed(() => {
    const { scoreId, scoreTitle, voiceId } = this.defaults();
    return { scoreId: scoreId ?? undefined, scoreTitle: scoreTitle ?? undefined, voiceId: voiceId ?? undefined };
  });

  protected readonly valid = computed(() => sendable(this.items()));
  protected readonly taken = computed(() => new Map(this.valid().map((item) => [item.key, takenVoices(this.valid(), item)])));
  protected readonly invalidCount = computed(() => this.items().length - this.valid().length);
  protected readonly unassigned = computed(() => this.valid().filter((item) => !item.scoreId || !item.voiceId).length);

  protected readonly viewport = inject(ViewportService);
  private readonly scoreIds = computed(() => [...new Set(this.valid().flatMap((item) => item.scoreId ?? []))].sort(), { equal: sameList });
  private readonly occupied = rxResource({
    params: () => (this.open() && this.scoreIds().length ? this.scoreIds() : undefined),
    stream: ({ params }) => this.api.get(apiUrl('uploads', 'occupiedVoices'), occupiedVoicesResponseSchema, { scoreId: params }),
  });
  protected readonly replacing = computed(() => {
    const occupied = selectOr(this.occupied, (v) => v.items, []);
    return new Set(this.valid().filter((item) => replacesSheet(item, occupied)).map((item) => item.key));
  });

  constructor() {
    effect(() => {
      const request = this.launcher.request();
      untracked(() => {
        if (request && !this.open()) {
          this.items.set([]);
          this.defaults.set({ scoreId: request.scoreId ?? null, scoreTitle: request.scoreTitle ?? null, voiceId: request.voiceId ?? null });
          this.splitKey.set(null);
          this.progress.set(0);
          this.voices.reloadOptions();
          this.open.set(true);
        }
      });
    });
    effect(() => {
      if (this.open()) return;
      untracked(() => {
        this.splitKey.set(null);
        this.cancelUpload();
        this.launcher.close();
      });
    });
    effect(() => {
      const mode = selectOr(this.uploadOptions, (options) => options.defaultImageMode, null);
      if (mode) untracked(() => this.imageMode.set(mode));
    });
  }

  protected size(item: UploadItem): string {
    return formatSize(item.file.size);
  }

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    void this.add(Array.from(input.files ?? []));
    input.value = '';
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    void this.add(Array.from(event.dataTransfer?.files ?? []));
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected remove(key: string): void {
    this.items.update((items) => items.filter((item) => item.key !== key));
  }

  protected setScore(key: string, score: ChosenScore | null): void {
    this.patch(key, { scoreId: score?.id ?? null, scoreTitle: score?.title ?? null, scoreSource: 'manual' });
  }

  protected setVoice(key: string, voiceId: string | null): void {
    this.patch(key, { voiceId, voiceSource: 'manual' });
  }

  protected setDefaultScore(score: ChosenScore | null): void {
    void this.changeDefaults({ scoreId: score?.id ?? null, scoreTitle: score?.title ?? null });
  }

  protected setDefaultVoice(voiceId: string | null): void {
    void this.changeDefaults({ voiceId });
  }

  protected onSplit(parts: SplitPart[]): void {
    const key = this.splitKey();
    if (key) this.items.update((items) => replaceWithParts(items, key, parts));
    this.splitKey.set(null);
  }

  protected readonly chosenScore = chosenScore;

  protected setImageMode(value: string): void {
    const mode = UPLOAD_IMAGE_MODES.find((m) => m === value);
    if (mode) this.imageMode.set(mode);
  }

  protected cancelConversion(): void {
    this.conversion?.abort();
  }

  protected cancelUpload(): void {
    this.upload?.abort();
    this.conversion?.abort();
  }

  protected async send(): Promise<void> {
    if (!this.valid().length) return;
    this.sending.set(true);
    this.progress.set(0);
    const sent = new Set<string>();
    const upload = new AbortController();
    this.upload = upload;
    try {
      const items = await this.convertScans(this.valid());
      if (!items) return;
      const total = items.reduce((sum, item) => sum + item.file.size, 0) || 1;
      let done = 0;
      const results: UploadSheetsResponse['items'] = [];
      for (const batch of batches(items)) {
        const response = await this.sendBatch(batch, upload.signal, (loaded) => this.progress.set(Math.round(((done + loaded) / total) * 100)));
        results.push(...response.items);
        batch.forEach((item) => sent.add(item.key));
        done += batch.reduce((sum, item) => sum + item.file.size, 0);
      }
      const approved = results.filter((item) => item.status === 'approved').length;
      const key = approved === results.length ? 'upload.doneApproved' : approved > 0 ? 'upload.donePartly' : 'upload.done';
      this.sonner.success(this.transloco.translate(pluralKey(key, results.length), { count: results.length, approved }));
      this.review.refresh();
      this.launcher.notifyCompleted();
      this.open.set(false);
    } catch (error) {
      if (sent.size) {
        this.items.update((list) => list.filter((item) => !sent.has(item.key)));
        this.review.refresh();
        this.launcher.notifyCompleted();
      }
      if (upload.signal.aborted) this.sonner.info(this.transloco.translate('upload.cancelled'));
      else this.sonner.error(this.transloco.translate(isApiProblem(error) ? error.messageKey : 'errors.unknown'));
    } finally {
      this.upload = null;
      this.sending.set(false);
    }
  }

  private async convertScans(items: readonly UploadItem[]): Promise<UploadItem[] | null> {
    const mode = this.imageMode();
    if (mode === 'original' || !this.canConvert()) return [...items];
    const controller = new AbortController();
    this.conversion = controller;
    let failed = 0;
    const result: UploadItem[] = [];
    try {
      for (const item of items) {
        if (!convertsOnUpload(item, this.canApprove(), mode)) {
          result.push(item);
          continue;
        }
        const name = item.file.name;
        this.converting.set({ name, page: 0, total: 0 });
        try {
          const converted = await this.converter.convert(item.file, mode, {
            signal: controller.signal,
            onProgress: (page, total) => this.converting.set({ name, page, total }),
          });
          result.push(converted ? { ...item, file: converted.file } : item);
        } catch (error) {
          if (isAbort(error)) throw error;
          failed++;
          result.push(item);
        }
      }
    } catch (error) {
      if (isAbort(error)) return null;
      throw error;
    } finally {
      this.converting.set(null);
      this.conversion = null;
    }
    if (failed) this.sonner.warning(this.transloco.translate(pluralKey('upload.imageMode.failed', failed), { count: failed }));
    return result;
  }

  private sendBatch(items: readonly UploadItem[], signal: AbortSignal, progress: (loaded: number) => void): Promise<UploadSheetsResponse> {
    const form = new FormData();
    for (const item of items) form.append(UPLOAD_FILE_FIELD, item.file, item.file.name);
    form.append(UPLOAD_META_FIELD, JSON.stringify(uploadMeta(items)));
    signal.throwIfAborted();
    return firstValueFrom(
      this.api.uploadWithProgress(apiUrl('uploads', 'uploadSheets'), form, uploadSheetsResponseSchema, progress).pipe(
        takeUntil(fromEvent(signal, 'abort')),
        throwIfEmpty(() => signal.reason),
      ),
    );
  }

  private async add(files: File[]): Promise<void> {
    this.items.set(addFiles(this.items(), files, this.defaults()));
    await this.suggest();
  }

  private async changeDefaults(change: Partial<UploadDefaults>): Promise<void> {
    this.defaults.update((defaults) => ({ ...defaults, ...change }));
    this.items.update((items) => applyDefaults(items, this.defaults()));
    await this.suggest();
  }

  private async suggest(): Promise<void> {
    await Promise.allSettled([
      ...batches(fileNamesWithout(this.items(), 'voiceSource')).map(async (fileName) => {
        const { items } = await firstValueFrom(this.api.get(apiUrl('uploads', 'voiceSuggestions'), voiceSuggestionsResponseSchema, { fileName }));
        const voices = new Map(items.map((item) => [item.fileName, item.voice]));
        this.items.update((current) => suggestVoices(current, voices));
      }),
      ...batches(fileNamesWithout(this.items(), 'scoreSource')).map(async (fileName) => {
        const { items } = await firstValueFrom(this.api.get(apiUrl('uploads', 'scoreSuggestions'), scoreSuggestionsResponseSchema, { fileName }));
        const scores = new Map(items.map((item) => [item.fileName, item.score]));
        this.items.update((current) => suggestScores(current, scores));
      }),
    ]);
  }

  private patch(key: string, patch: Partial<UploadItem>): void {
    this.items.update((items) => items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }
}
