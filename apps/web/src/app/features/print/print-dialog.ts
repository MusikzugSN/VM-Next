import { afterNextRender, ChangeDetectionStrategy, Component, computed, effect, inject, Injector, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DecimalPipe, DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleAlert, lucideTriangleAlert } from '@ng-icons/lucide';
import {
  APP_ROUTES,
  MAX_PRINT_COPIES,
  MAX_PRINT_VOICES,
  PRINT_SERVICE_CONTRACT,
  apiUrl,
  appPath,
  downloadFileName,
  printJobResponseSchema,
  printPlanResponseSchema,
  scoreEnsembleOptionsResponseSchema,
  type PrintJobDocument,
  type PrintJobResponse,
  type PrintMode,
  type PrintPlanResponse,
  type PrintVoiceSet,
  type VoiceRef,
} from '@vm-web/shared';
import { catchError, firstValueFrom, from, of } from 'rxjs';

import { VmBadge, VmButton, VmCheckbox, VmChip, VmDialogImports, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmToastService } from '@vm-web/ui';

import { PrintLauncher, type PrintRequest } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { PluralPipe } from '../../core/i18n/plural.pipe';
import { isApiProblem } from '../../core/api/api-problem';
import { ViewportService } from '../../core/layout/viewport';
import { openPdfTab, pieceFileName, printPdf, sharePdfs } from '../../core/print/browser-print';
import { PRINT_SERVICE, PrintServiceFailure, type PrintServiceIssue } from '../../core/print/print-service-client';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { ToggleField } from '../../shared/ui/toggle-field';
import { VoiceChipPicker } from '../../shared/ui/voice-chip-picker';
import { chooseRoute, pieceTitle, planScores, printQuery, sheetsLabel, type PrintOptions, type PrintQueue, type ServiceAvailability } from './print-model';
import { toggleSetItem } from '../../core/util/sets';
import { valueOr } from '../../core/util/resource-value';
import { PrintServiceGuide } from './print-service-guide';

@Component({
  selector: 'vm-print-dialog',
  imports: [DecimalPipe, RouterLink, VmBadge, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, NgIcon, TranslocoPipe, PluralPipe, VmButton, VmDialogImports, VmSelect, ToggleField, VmChip, VoiceChipPicker, PrintServiceGuide],
  viewProviders: [provideIcons({ lucideCircleAlert, lucideTriangleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './print-dialog.html',
})
export class PrintDialog {
  private readonly api = inject(ApiClient);
  private readonly launcher = inject(PrintLauncher);
  private readonly service = inject(PRINT_SERVICE);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly sonner = inject(VmToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly voices = inject(VoiceContextStore);
  private readonly session = inject(SessionStore);
  protected readonly viewport = inject(ViewportService);

  protected readonly open = signal(false);
  protected readonly request = signal<PrintRequest | null>(null);

  protected readonly mode = signal<PrintOptions['mode']>('all');
  protected readonly selectedScores = signal<ReadonlySet<string>>(new Set());
  protected readonly voiceIds = signal<readonly string[]>([]);
  protected readonly voiceChoices = signal<readonly VoiceRef[]>([]);
  protected readonly maxVoices = MAX_PRINT_VOICES;
  protected readonly voicePickerOpen = signal(false);
  protected readonly selectedVoiceSet = computed<ReadonlySet<string>>(() => new Set(this.voiceIds()));
  protected readonly voicesFull = computed(() => this.voiceIds().length >= MAX_PRINT_VOICES);
  protected readonly voiceSet = signal<PrintVoiceSet>('chosen');
  protected readonly lineupMode = computed(() => this.voiceSet() === 'lineup');
  protected readonly canPrintLineup = computed(() => this.session.can('score.view') || this.session.can('folder.view') || this.session.can('event.view'));
  protected readonly ensembleId = signal<string | null>(null);
  protected readonly copies = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly maxCopies = MAX_PRINT_COPIES;
  protected readonly lineup = signal<PrintPlanResponse['lineup']>(null);
  protected readonly choosesEnsemble = computed(() => {
    const request = this.request();
    return this.lineupMode() && !!request && (request.scope === 'score' || (request.scope === 'selection' && !request.folderId && !request.eventId));
  });
  private readonly ensembleOptions = rxResource({
    params: () => (this.choosesEnsemble() && this.session.can('score.view') ? true : undefined),
    stream: () => this.api.get(apiUrl('scores', 'ensembleOptions'), scoreEnsembleOptionsResponseSchema).pipe(catchError(() => of({ items: [], defaultEnsembleId: null }))),
  });
  protected readonly ensembles = computed(() => valueOr(this.ensembleOptions, null)?.items ?? []);
  protected readonly withSubstitutes = signal(true);
  protected readonly march = signal(false);
  protected readonly printerId = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly queue = signal<PrintQueue | null>(null);
  protected readonly nextPiece = computed(() => {
    const queue = this.queue();
    return queue?.job.documents.find((d) => !queue.done.has(d.index)) ?? null;
  });
  protected readonly nextPosition = computed(() => {
    const queue = this.queue();
    const next = this.nextPiece();
    return queue && next ? { current: queue.job.documents.indexOf(next) + 1, total: queue.job.documents.length } : null;
  });

  protected readonly options = computed<PrintOptions>(() => ({
    mode: this.mode(),
    scoreIds: [...this.selectedScores()],
    voiceIds: this.voiceIds(),
    substitutes: this.withSubstitutes() ? 'fallback' : 'none',
    layout: this.march() ? 'march' : 'standard',
    voiceSet: this.voiceSet(),
    ensembleId: this.choosesEnsemble() ? this.ensembleId() : null,
    copies: this.copies(),
  }));
  protected readonly hasVoices = computed(() => this.lineupMode() || this.voiceIds().length > 0);
  protected readonly ready = computed(() => this.hasVoices() && (this.mode() === 'all' || this.selectedScores().size > 0));
  protected readonly triedWithoutChoice = signal(false);
  protected readonly missingVoice = computed(() => this.triedWithoutChoice() && !this.hasVoices());
  protected readonly missingScore = computed(() => this.triedWithoutChoice() && this.hasVoices() && this.mode() === 'selection' && this.selectedScores().size === 0);
  protected readonly withCopies = computed(() => this.current()?.documents.some((d) => d.copies > 1) ?? false);

  private readonly fullPlan = rxResource({
    params: () => {
      const request = this.request();
      return request && (request.scope === 'folder' || request.scope === 'event') && this.open() && this.hasVoices() ? { request, options: { ...this.options(), mode: 'all' as const, layout: 'standard' as const } } : undefined;
    },
    stream: ({ params }) => this.api.get(apiUrl('print', 'printPlan'), printPlanResponseSchema, printQuery(params.request, params.options)),
  });
  protected readonly selectableScores = computed(() => (this.fullPlan.hasValue() ? planScores(this.fullPlan.value()) : []));

  protected readonly plan = rxResource({
    params: () => {
      const request = this.request();
      return request && this.open() && this.ready() ? { request, options: this.options() } : undefined;
    },
    stream: ({ params }) => this.api.get(apiUrl('print', 'printPlan'), printPlanResponseSchema, printQuery(params.request, params.options)),
  });
  protected readonly current = computed(() => (this.plan.hasValue() && this.ready() ? this.plan.value() : null));

  protected readonly serviceState = rxResource({
    params: () => {
      const plan = this.current();
      return plan && this.viewport.isDesktop() && (plan.route === 'print-service' || this.service.seenBefore()) ? this.request() : undefined;
    },
    stream: () => from(this.service.state()),
  });
  protected readonly printers = computed(() => {
    const state = valueOr(this.serviceState, null);
    return state?.kind === 'ready' ? state.status.printers : [];
  });
  protected readonly serviceIssue = computed<PrintServiceIssue | null>(() => {
    const state = valueOr(this.serviceState, null);
    return state && state.kind !== 'ready' ? state : null;
  });
  protected readonly browserChosen = signal(false);
  private readonly serviceAvailability = computed<ServiceAvailability>(() => {
    if (this.serviceState.isLoading()) return 'checking';
    const state = valueOr(this.serviceState, null);
    if (!state) return 'unknown';
    return state.kind === 'ready' ? 'ready' : 'unavailable';
  });
  protected readonly noPages = computed(() => this.current()?.totalPages === 0);
  protected readonly action = computed(() => {
    const plan = this.current();
    if (!plan || plan.totalPages === 0) return null;
    return chooseRoute({ route: plan.route, desktop: this.viewport.isDesktop(), service: this.serviceAvailability(), browserChosen: this.browserChosen() });
  });
  protected readonly canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

  constructor() {
    effect(() => {
      const request = this.launcher.request();
      untracked(() => {
        if (request && !this.open()) this.start(request);
      });
    });
    effect(() => {
      if (this.open()) return;
      untracked(() => {
        this.launcher.close();
        const queue = this.queue();
        if (queue) {
          this.closeJob(queue.job.token);
          this.queue.set(null);
        }
      });
    });
    effect(() => {
      const printers = this.printers();
      untracked(() => {
        if (!printers.some((p) => p.id === this.printerId())) this.printerId.set(printers.find((p) => p.isDefault)?.id ?? printers[0]?.id ?? null);
      });
    });
    effect(() => {
      if (!this.plan.hasValue()) return;
      const lineup = this.plan.value().lineup;
      untracked(() => this.lineup.set(lineup));
    });
    effect(() => {
      const options = valueOr(this.ensembleOptions, null);
      untracked(() => {
        if (options && !this.ensembleId()) this.ensembleId.set(options.defaultEnsembleId ?? options.items[0]?.id ?? null);
      });
    });
    effect(() => {
      const scores = this.selectableScores();
      untracked(() => {
        if (this.selectedScores().size === 0 && scores.length) this.selectedScores.set(new Set(scores.map((s) => s.scoreId)));
      });
    });
  }

  private start(request: PrintRequest): void {
    const active = this.voices.activeVoices();
    const preselected = request.voiceIds?.length || request.preselect === 'none' ? [...(request.voiceIds ?? [])] : active.map((v) => v.id);
    const known = new Map([...active, ...this.voices.profileVoices()].map((v) => [v.id, v]));
    for (const id of preselected) if (!known.has(id)) known.set(id, this.voiceRef(id));
    this.request.set(request);
    this.mode.set('all');
    this.triedWithoutChoice.set(false);
    this.selectedScores.set(new Set());
    this.voiceChoices.set([...known.values()]);
    this.voiceIds.set(preselected);
    this.withSubstitutes.set(true);
    this.voiceSet.set('chosen');
    this.ensembleId.set(null);
    this.copies.set(new Map());
    this.lineup.set(null);
    this.march.set(false);
    this.voicePickerOpen.set(false);
    this.queue.set(null);
    this.browserChosen.set(false);
    this.open.set(true);
  }

  protected toggleVoice(id: string): void {
    this.voiceIds.update((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX_PRINT_VOICES ? [...ids, id] : ids));
  }

  protected setVoiceSet(set: PrintVoiceSet): void {
    this.voiceSet.set(set);
    this.copies.set(new Map());
    this.lineup.set(null);
  }

  protected chooseEnsemble(id: string): void {
    if (!id || id === this.ensembleId()) return;
    this.ensembleId.set(id);
    this.copies.set(new Map());
    this.lineup.set(null);
  }

  protected copiesOf(voiceId: string, stored: number): number {
    return this.copies().get(voiceId) ?? stored;
  }

  protected setCopies(voiceId: string, value: number): void {
    const copies = Number.isFinite(value) ? Math.min(MAX_PRINT_COPIES, Math.max(0, Math.round(value))) : 0;
    this.copies.update((current) => new Map(current).set(voiceId, copies));
  }

  protected pickVoice(id: string): void {
    if (!this.voiceChoices().some((v) => v.id === id)) this.voiceChoices.update((list) => [...list, this.voiceRef(id)]);
    this.toggleVoice(id);
  }

  protected toggleScore(id: string): void {
    this.selectedScores.update((current) => toggleSetItem(current, id));
  }

  protected documentTitle(doc: PrintJobDocument): string {
    if (doc.kind === 'piece') return pieceTitle(doc);
    const key = doc.firstSheet === doc.lastSheet ? 'print.march.blockOne' : 'print.march.block';
    return this.transloco.translate(key, { first: doc.firstSheet, last: doc.lastSheet });
  }

  private documentFileName(doc: PrintJobDocument): string {
    return doc.kind === 'piece' ? pieceFileName(doc) : downloadFileName(this.documentTitle(doc), 'pdf');
  }

  protected setupPath(ensembleId: string): string {
    return appPath(APP_ROUTES.library.printSetupEnsemble, { ensembleId });
  }

  protected sheets(sheets: number, mode: PrintMode) {
    return sheetsLabel(sheets, mode);
  }

  protected recheckService(): void {
    this.serviceState.reload();
  }

  protected async printInBrowserInstead(): Promise<void> {
    if (this.busy()) return;
    this.browserChosen.set(true);
    await this.printInBrowser();
  }

  protected async run(): Promise<void> {
    if (!this.ready()) return this.showMissingChoice();
    const action = this.action();
    if (!action || this.busy()) return;
    if (action === 'device') return this.openOnDevice();
    if (action === 'service') return this.sendToService();
    return this.printInBrowser();
  }

  private async printInBrowser(): Promise<void> {
    const job = await this.createJob();
    if (!job) return;
    if (job.documents.length > 1) {
      this.queue.set({ kind: 'browser', job, done: new Set(), files: new Map() });
      return;
    }
    if (await this.printPiece(job, job.documents[0])) this.finish(job);
  }

  protected async printNext(): Promise<void> {
    const queue = this.queue();
    const piece = this.nextPiece();
    if (!queue || !piece || this.busy()) return;
    if (!(await this.printPiece(queue.job, piece))) return;
    this.markDone(piece.index);
    if (!this.nextPiece()) this.finish(queue.job);
  }

  private async printPiece(job: PrintJobResponse, piece: PrintJobDocument): Promise<boolean> {
    const pdf = await this.loadPiece(job, piece);
    if (!pdf) return false;
    try {
      await printPdf(pdf);
      return true;
    } catch {
      this.toastError('print.browserFailed');
      return false;
    }
  }

  private async openOnDevice(): Promise<void> {
    const tab = openPdfTab();
    const job = await this.createJob();
    if (!job) return tab.close();
    if (job.documents.length > 1) {
      tab.close();
      this.queue.set({ kind: 'device', job, done: new Set(), files: new Map() });
      void this.preload(job);
      return;
    }
    const pdf = await this.loadPiece(job, job.documents[0]);
    if (!pdf) return tab.close();
    tab.load(pdf);
    this.finish(job);
  }

  protected async openPiece(piece: PrintJobDocument): Promise<void> {
    const queue = this.queue();
    if (!queue) return;
    const tab = openPdfTab();
    const pdf = await this.loadPiece(queue.job, piece);
    if (!pdf) return tab.close();
    tab.load(pdf);
    this.markDone(piece.index);
  }

  protected async share(): Promise<void> {
    const queue = this.queue();
    const job = queue?.job ?? (await this.createJob());
    if (!job) return;
    const files: { pdf: Blob; fileName: string }[] = [];
    for (const piece of job.documents) {
      const pdf = await this.loadPiece(job, piece);
      if (!pdf) return;
      files.push({ pdf, fileName: this.documentFileName(piece) });
    }
    if (await sharePdfs(files, this.request()?.title ?? '')) this.finish(job);
    else this.toastError('print.shareUnsupported');
  }

  private async sendToService(): Promise<void> {
    const request = this.request();
    if (!request) return;
    const job = await this.createJob();
    if (!job) return;
    this.busy.set(true);
    try {
      await this.service.submitJob({
        contract: PRINT_SERVICE_CONTRACT,
        token: job.token,
        source: { kind: this.mode() === 'selection' && request.scope !== 'score' ? 'selection' : request.scope, title: request.title || '–', voices: this.voiceNames() },
        printerId: this.printerId(),
        documents: job.documents.map((d) => ({ index: d.index, title: this.documentTitle(d), pages: d.pages, copies: d.copies })),
      });
      this.sonner.success(this.transloco.translate('print.sent'), { description: this.transloco.translate('print.sentHint') });
      this.open.set(false);
    } catch (error) {
      this.toastError(error instanceof PrintServiceFailure ? `print.serviceErrors.${error.code}` : 'print.serviceErrors.internal-error');
      this.serviceState.reload();
    } finally {
      this.busy.set(false);
    }
  }

  private async createJob(): Promise<PrintJobResponse | null> {
    const request = this.request();
    if (!request) return null;
    this.busy.set(true);
    try {
      return await firstValueFrom(this.api.post(apiUrl('print', 'printJob'), printQuery(request, this.options()), printJobResponseSchema));
    } catch (error) {
      this.toastError(this.errorKey(error));
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  private async loadPiece(job: PrintJobResponse, piece: PrintJobDocument): Promise<Blob | null> {
    const cached = this.queue()?.files.get(piece.index);
    if (cached) return cached;
    this.busy.set(true);
    try {
      const pdf = await firstValueFrom(this.api.getBlob(apiUrl('print', 'printJobDocument', { token: job.token, index: String(piece.index) })));
      this.queue.update((q) => (q && q.job.token === job.token ? { ...q, files: new Map(q.files).set(piece.index, pdf) } : q));
      return pdf;
    } catch (error) {
      this.toastError(this.errorKey(error));
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  private async preload(job: PrintJobResponse): Promise<void> {
    for (const piece of job.documents) {
      if (this.queue()?.job.token !== job.token) return;
      if (!(await this.loadPiece(job, piece))) return;
    }
  }

  private markDone(index: number): void {
    this.queue.update((q) => (q ? { ...q, done: new Set(q.done).add(index) } : q));
  }

  private finish(job: PrintJobResponse): void {
    this.closeJob(job.token);
    this.open.set(false);
  }

  private closeJob(token: string): void {
    firstValueFrom(this.api.postVoid(apiUrl('print', 'closePrintJob', { token }))).catch(() => undefined);
  }

  private voiceNames(): string[] {
    const lineup = this.lineup();
    if (this.lineupMode() && lineup) return [this.transloco.translate('print.lineupSource', { name: lineup.ensemble.name })];
    const ids = new Set(this.voiceIds());
    return this.voiceChoices()
      .filter((v) => ids.has(v.id))
      .map((v) => v.name);
  }

  private voiceRef(id: string): VoiceRef {
    for (const group of this.voices.options()) {
      const voice = group.voices.find((v) => v.id === id);
      if (voice) return { id, name: voice.name, instrumentId: group.instrument.id };
    }
    return { id, name: '–', instrumentId: '' };
  }

  protected errorKey(error: unknown): string {
    return isApiProblem(error) ? error.messageKey : 'errors.unknown';
  }

  private toastError(key: string): void {
    this.sonner.error(this.transloco.translate(key));
  }

  private showMissingChoice(): void {
    this.triedWithoutChoice.set(true);
    const target = this.hasVoices() ? 'print-score-list' : 'print-voice-add';
    afterNextRender(() => this.document.getElementById(target)?.focus(), { injector: this.injector });
  }
}
