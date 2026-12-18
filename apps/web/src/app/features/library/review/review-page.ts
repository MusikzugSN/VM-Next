import { DatePipe } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, Injector, input, signal, untracked, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronLeft,
  lucideChevronRight,
  lucideCrop,
  lucidePanelLeftClose,
  lucidePanelLeftOpen,
  lucideRotateCw,
  lucideUpload,
  lucideZoomIn,
  lucideZoomOut,
} from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  approveUploadResponseSchema,
  rejectUploadResponseSchema,
  replaceUploadFileResponseSchema,
  reviewQueueResponseSchema,
  uploadDetailsResponseSchema,
  UPLOAD_FILE_FIELD,
  UPLOAD_IMAGE_MODES,
  uploadOptionsResponseSchema,
  type UploadImageMode,
  type ReviewQueueItem,
} from '@vm-web/shared';
import { firstValueFrom, from, map, switchMap, tap } from 'rxjs';

import { VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmSelect, VmTextarea, VmToastService } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { onUploadCompleted } from '../../../core/actions/on-upload';
import { UploadLauncher } from '../../../core/actions/pending-features';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { cursorList } from '../../../core/api/cursor-list';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ViewportService } from '../../../core/layout/viewport';
import { ReviewCountStore } from '../../../core/review/review-count.store';
import { ListState } from '../../../shared/ui/list-state';
import { PageProblem } from '../../../shared/ui/page-problem';
import { ScoreSearchSelect, type ChosenScore } from '../../../shared/ui/score-search-select';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { VoiceSelect } from '../../../shared/ui/voice-select';
import { clampCrop, initialPages, isTypingTarget, NO_CROP, rotate, toTransforms, type CropMargins, type PageState } from './review-model';
import { ReviewPreview } from './review-preview';
import { selectOr, valueOr } from '../../../core/util/resource-value';
import { isAbort, ScanConverter } from '../../uploads/scan-convert/scan-converter';
import { FocusNewItems } from '../../../shared/ui/focus-new-items';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

@Component({
  selector: 'vm-library-review-page',
  imports: [FocusNewItems, VmCheckbox, VmField, VmFieldLabel, VmFieldError, VmSelect,
    DatePipe,
    RouterLink,
    NgIcon,
    TranslocoPipe,
    PluralPipe,
    VmButton, VmIconButton,
    VmTextarea,
    ListState,
    PageProblem,
    ScoreSearchSelect,
    StatusBadge,
    VoiceSelect,
    ReviewPreview,
  ],
  viewProviders: [
    provideIcons({
      lucideChevronLeft,
      lucideChevronRight,
      lucideRotateCw,
      lucideCrop,
      lucideZoomIn,
      lucideZoomOut,
      lucidePanelLeftClose,
      lucidePanelLeftOpen,
      lucideUpload,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './review-page.html',
})
export class ReviewPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly uploads = inject(UploadLauncher);
  private readonly reviewCount = inject(ReviewCountStore);
  private readonly transloco = inject(TranslocoService);
  protected readonly viewport = inject(ViewportService);
  private readonly converter = inject(ScanConverter);
  private readonly sonner = inject(VmToastService);

  readonly uploadId = input<string>();

  protected readonly queueOpen = signal(true);
  protected readonly total = signal(0);
  protected readonly queue = cursorList({
    params: () => null,
    fetch: (_p, cursor) =>
      this.api.get(apiUrl('review', 'queue'), reviewQueueResponseSchema, { cursor }).pipe(tap((page) => this.total.set(page.totalPending))),
  });

  protected readonly details = rxResource({
    params: () => this.uploadId(),
    stream: ({ params }) => this.api.get(apiUrl('review', 'uploadDetails', { uploadId: params }), uploadDetailsResponseSchema),
  });
  protected readonly upload = computed(() => valueOr(this.details, null));
  protected readonly pdfUrl = computed(() => {
    const id = this.uploadId();
    return id ? apiUrl('review', 'uploadPdf', { uploadId: id }) : null;
  });
  protected readonly position = computed(() => {
    const index = this.queue.items().findIndex((item) => item.uploadId === this.uploadId());
    return index < 0 ? null : index + 1;
  });

  protected readonly score = signal<ChosenScore | null>(null);
  protected readonly voiceId = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly replaceExisting = signal(false);
  protected readonly pages = signal<PageState[]>([]);
  protected readonly page = signal(1);
  protected readonly zoomIndex = signal(2);
  protected readonly cropping = signal(false);
  protected readonly busy = signal(false);
  protected readonly reasonMissing = signal(false);
  protected readonly announcement = signal('');

  protected readonly imageModes = UPLOAD_IMAGE_MODES;
  protected readonly canConvert = this.converter.supported();
  protected readonly imageMode = signal<UploadImageMode>('original');
  protected readonly showConverted = signal(false);
  protected readonly converting = signal<{ page: number; total: number } | null>(null);
  private conversion: AbortController | null = null;
  private readonly replaced = new Set<string>();
  private readonly uploadOptions = rxResource({
    params: () => (this.canConvert ? true : undefined),
    stream: () => this.api.get(apiUrl('uploads', 'uploadOptions'), uploadOptionsResponseSchema),
  });
  protected readonly originalBytes = rxResource({
    params: () => {
      const url = this.pdfUrl();
      return url && this.canConvert && this.imageMode() !== 'original' && this.showConverted() ? url : undefined;
    },
    stream: ({ params }) => this.api.getBlob(params).pipe(switchMap((blob) => from(blob.arrayBuffer())), map((buffer) => new Uint8Array(buffer))),
  });
  protected readonly convertedPage = rxResource({
    params: () => {
      const bytes = valueOr(this.originalBytes, null);
      const mode = this.imageMode();
      return bytes && mode !== 'original' && this.showConverted() ? { bytes, mode, page: this.page() } : undefined;
    },
    stream: ({ params }) => from(this.converter.previewPage(params.bytes, params.page, params.mode)),
  });
  protected readonly comparing = computed(() => this.canConvert && this.imageMode() !== 'original' && this.showConverted());
  protected readonly previewSrc = computed<string | Uint8Array | null>(() => {
    if (!this.comparing()) return this.pdfUrl();
    return valueOr(this.convertedPage, null) ?? this.pdfUrl();
  });
  protected readonly previewPage = computed(() => (this.comparing() && valueOr(this.convertedPage, null) ? 1 : this.page()));
  protected readonly vectorPage = computed(() => this.comparing() && this.convertedPage.hasValue() && this.convertedPage.value() === null);

  protected readonly current = computed<PageState | null>(() => this.pages()[this.page() - 1] ?? null);
  protected readonly zoom = computed(() => ZOOM_STEPS[this.zoomIndex()]);
  protected readonly keptPages = computed(() => this.pages().filter((p) => p.keep).length);
  protected readonly canReplace = computed(() => this.session.can('score.delete'));
  protected readonly canUpload = computed(() => this.session.can('sheet.upload'));
  protected readonly needsReplace = computed(() => !!this.upload()?.existingSheetId);
  protected readonly canApprove = computed(
    () => !!this.score() && !!this.voiceId() && this.keptPages() > 0 && (!this.needsReplace() || this.replaceExisting()) && !this.busy(),
  );

  private readonly reasonField = viewChild<string, ElementRef<HTMLTextAreaElement>>('reasonField', { read: ElementRef });
  private readonly workspace = viewChild<string, ElementRef<HTMLElement>>('workspace', { read: ElementRef });
  private readonly injector = inject(Injector);
  private refocusWorkspace = false;

  constructor() {
    effect(() => {
      if (this.uploadId()) return;
      const first = this.queue.items()[0];
      if (first) untracked(() => this.openUpload(first.uploadId, true));
    });
    effect(() => {
      const upload = this.upload();
      if (!upload) return;
      untracked(() => {
        this.score.set(upload.score ? { id: upload.score.id, title: upload.score.name } : null);
        this.voiceId.set(upload.voice?.id ?? null);
        this.reason.set('');
        this.reasonMissing.set(false);
        this.replaceExisting.set(false);
        this.pages.set(initialPages(upload.pageCount));
        this.page.set(1);
        this.cropping.set(false);
        this.restoreWorkspaceFocus();
      });
    });
    effect(() => {
      const mode = selectOr(this.uploadOptions, (options) => options.defaultImageMode, null);
      if (mode) untracked(() => this.imageMode.set(mode));
    });
    onUploadCompleted(() => this.queue.reload());
  }

  protected link(item: ReviewQueueItem): string {
    return appPath(APP_ROUTES.library.reviewUpload, { uploadId: item.uploadId });
  }

  protected setImageMode(value: string): void {
    const mode = UPLOAD_IMAGE_MODES.find((m) => m === value);
    if (mode) this.imageMode.set(mode);
    if (mode === 'original') this.showConverted.set(false);
  }

  protected cancelConversion(): void {
    this.conversion?.abort();
  }

  protected onPageCount(count: number): void {
    if (this.comparing()) return;
    if (count !== this.pages().length) this.pages.set(initialPages(count));
  }

  protected goPage(delta: number): void {
    this.page.update((p) => Math.min(Math.max(1, p + delta), Math.max(1, this.pages().length)));
  }

  protected startUpload(): void {
    this.uploads.open();
  }

  protected rotateCurrent(): void {
    this.updateCurrent((p) => ({ ...p, rotation: rotate(p.rotation), crop: null }));
    this.announcement.set(this.transloco.translate('library.review.rotated', { page: this.page(), degrees: this.current()?.rotation ?? 0 }));
  }

  protected toggleKeep(): void {
    this.updateCurrent((p) => ({ ...p, keep: !p.keep }));
  }

  protected setCrop(side: keyof CropMargins, value: string): void {
    this.updateCurrent((p) => ({ ...p, crop: clampCrop({ ...(p.crop ?? NO_CROP), [side]: Number(value) }) }));
  }

  protected resetCrop(): void {
    this.updateCurrent((p) => ({ ...p, crop: null }));
  }

  protected cropValue(side: keyof CropMargins): number {
    return this.current()?.crop?.[side] ?? 0;
  }

  protected zoomBy(delta: number): void {
    this.zoomIndex.update((i) => Math.min(Math.max(0, i + delta), ZOOM_STEPS.length - 1));
  }

  protected async approve(): Promise<void> {
    const upload = this.upload();
    const score = this.score();
    const voiceId = this.voiceId();
    if (!upload || !score || !voiceId || !this.canApprove()) return;
    this.busy.set(true);
    const converted = await this.convertBeforeApproval(upload.uploadId);
    if (!converted) {
      this.busy.set(false);
      return;
    }
    const done = await this.actions.runOnce(
      () =>
        this.api.post(
            apiUrl('review', 'approve', { uploadId: upload.uploadId }),
            { scoreId: score.id, voiceId, pages: toTransforms(this.pages()), replaceExisting: this.replaceExisting() },
            approveUploadResponseSchema,
          ),
      {
        success: { key: 'library.review.approved', params: { name: upload.fileName } },
        onProblem: (problem) => {
          if (isApiProblem(problem) && problem.code === 'upload-not-pending') {
            this.afterDecision(upload.nextUploadId);
          }
          return false;
        },
      },
    );
    this.busy.set(false);
    if (done) this.afterDecision(done.value.nextUploadId);
  }

  protected async reject(): Promise<void> {
    const upload = this.upload();
    if (!upload || this.busy()) return;
    if (!this.reason().trim()) {
      this.reasonMissing.set(true);
      this.reasonField()?.nativeElement.focus();
      return;
    }
    this.busy.set(true);
    const done = await this.actions.runOnce(
      () =>
        this.api.post(apiUrl('review', 'reject', { uploadId: upload.uploadId }), { reason: this.reason().trim() }, rejectUploadResponseSchema),
      { success: { key: 'library.review.rejected', params: { name: upload.fileName } } },
    );
    this.busy.set(false);
    if (done) this.afterDecision(done.value.nextUploadId);
  }

  protected openUpload(id: string | null | undefined, replaceUrl = false): void {
    if (!id) return;
    this.refocusWorkspace = this.focusInWorkspace();
    void this.router.navigateByUrl(appPath(APP_ROUTES.library.reviewUpload, { uploadId: id }), { replaceUrl });
  }

  private focusInWorkspace(): boolean {
    const active = document.activeElement;
    return !!active && !!this.workspace()?.nativeElement.contains(active);
  }

  private restoreWorkspaceFocus(): void {
    if (!this.refocusWorkspace) return;
    this.refocusWorkspace = false;
    afterNextRender(() => this.workspace()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    const upload = this.upload();
    if (!upload) return;
    switch (event.key) {
      case 'a':
      case 'A':
        event.preventDefault();
        void this.approve();
        break;
      case 'r':
      case 'R':
        event.preventDefault();
        void this.reject();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        this.openUpload(upload.previousUploadId);
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.openUpload(upload.nextUploadId);
        break;
    }
  }

  private async convertBeforeApproval(uploadId: string): Promise<boolean> {
    const mode = this.imageMode();
    const url = this.pdfUrl();
    if (mode === 'original' || !this.canConvert || !url || this.replaced.has(uploadId)) return true;
    const controller = new AbortController();
    this.conversion = controller;
    this.converting.set({ page: 0, total: 0 });
    try {
      const original = await firstValueFrom(this.api.getBlob(url));
      const result = await this.converter.convert(original, mode, {
        signal: controller.signal,
        onProgress: (page, total) => this.converting.set({ page, total }),
      });
      if (result) {
        const form = new FormData();
        form.append(UPLOAD_FILE_FIELD, result.file, result.file.name);
        await firstValueFrom(this.api.uploadWithProgress(apiUrl('review', 'replaceFile', { uploadId }), form, replaceUploadFileResponseSchema, () => undefined));
      }
      this.replaced.add(uploadId);
      return true;
    } catch (error) {
      if (isAbort(error)) return false;
      if (isApiProblem(error) && error.code === 'upload-not-pending') return true;
      this.sonner.warning(this.transloco.translate('library.review.imageMode.failed'));
      this.replaced.add(uploadId);
      return true;
    } finally {
      this.converting.set(null);
      this.conversion = null;
    }
  }

  private afterDecision(nextId: string | null): void {
    this.reviewCount.refresh();
    this.queue.reload();
    if (nextId) this.openUpload(nextId, true);
    else void this.router.navigateByUrl(APP_ROUTES.library.review, { replaceUrl: true });
  }

  private updateCurrent(change: (page: PageState) => PageState): void {
    const index = this.page() - 1;
    this.pages.update((pages) => pages.map((p, i) => (i === index ? change(p) : p)));
  }
}
