import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PRINT_DOCUMENT_MAX_BYTES,
  PRINT_JOB_TTL_SECONDS,
  PRINT_MAX_PAGES,
  printRuleFor,
  type PaperFormat,
  type PrintJobResponse,
  type PrintMedia,
  type PrintMode,
  type PrintPlanResponse,
  type PrintQuery,
  type PrintSides,
  type PrintSetupEnsemblesResponse,
} from '@vm-web/shared';
import { createHash, randomBytes } from 'node:crypto';
import type { AccessContext } from '../access/access-context';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { sheetFileName } from '../common/files/download-names';
import { ProblemException } from '../common/problem-details/problem.exception';
import { PrintRulesService } from '../print-rules/print-rules.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE, type IFileStorage } from '../storage/file-storage';
import { readOrNotFound } from '../storage/read-or-not-found';
import { streamToBuffer } from '../storage/stream-utils';
import { DownloadsRepository } from './downloads.repository';
import { OutputService, type OutputScope } from './output.service';
import { buildSingleDocumentPdf, mediaFor, printRoute, sheetsFor, sidesFor } from './print-layout';

const MAX_PARALLEL_DOCUMENTS = 2;

interface StoredPrintJob {
  userId: string;
  documents: { fileKey: string; sizeBytes: number; mode: PrintMode; paper: PaperFormat; fileName: string }[];
}

export interface PrintDocumentFile {
  bytes: Uint8Array;
  fileName: string;
  sides: PrintSides;
  media: PrintMedia;
}

@Injectable()
export class PrintService {
  private readonly logger = new Logger('Print');
  private running = 0;

  constructor(
    @Inject(DownloadsRepository) private readonly repo: DownloadsRepository,
    @Inject(OutputService) private readonly output: OutputService,
    @Inject(ClubSettingsRepository) private readonly settings: ClubSettingsRepository,
    @Inject(PrintRulesService) private readonly printRules: PrintRulesService,
    @Inject(FILE_STORAGE) private readonly storage: IFileStorage,
    @Inject(CACHE_SERVICE) private readonly cache: ICacheService,
  ) {}

  async plan(access: AccessContext, query: PrintQuery): Promise<PrintPlanResponse> {
    const plan = await this.output.plan(access, 'print', scopeOf(query), query.voiceId, query.substitutes);
    const context = await this.contextEnsemble(query);
    const effective = await this.printRules.effective(context);
    const setupEnsembleId = context ?? (await this.repo.rootEnsembleId());
    const documents = plan.documents.map((d) => {
      const { mode, paper } = printRuleFor(d.sheet.pageCount, effective.rules);
      return {
        scoreId: d.scoreId,
        number: d.number,
        title: d.title,
        voice: d.sheet.voice,
        kind: d.sheet.kind,
        pages: d.sheet.pageCount,
        mode,
        paper,
        sheets: sheetsFor(d.sheet.pageCount, mode),
      };
    });
    const totalPages = documents.reduce((sum, d) => sum + d.pages, 0);
    const { browserPrintPageLimit } = await this.settings.get();
    return {
      totalPages,
      pageLimit: browserPrintPageLimit,
      route: printRoute(totalPages, browserPrintPageLimit),
      rules: { source: effective.source, items: effective.rules },
      canEditSetup: !!setupEnsembleId && canEditSetup(access, setupEnsembleId),
      setupEnsembleId,
      documents,
      missing: plan.missing.map(({ entry, voice }) => ({ scoreId: entry.scoreId, number: entry.number, title: entry.title, voice })),
    };
  }

  async createJob(access: AccessContext, query: PrintQuery): Promise<PrintJobResponse> {
    const plan = await this.output.plan(access, 'print', scopeOf(query), query.voiceId, query.substitutes);
    if (!plan.documents.length) throw ProblemException.notFound('Nothing to print');
    const totalPages = plan.documents.reduce((sum, d) => sum + d.sheet.pageCount, 0);
    if (totalPages > PRINT_MAX_PAGES) {
      throw new ProblemException(413, 'print-too-large', `Print job of ${totalPages} pages exceeds the limit of ${PRINT_MAX_PAGES}`);
    }
    const { rules } = await this.printRules.effective(await this.contextEnsemble(query));
    const applied = plan.documents.map((d) => printRuleFor(d.sheet.pageCount, rules));
    const token = randomBytes(32).toString('base64url');
    const stored: StoredPrintJob = {
      userId: access.userId,
      documents: plan.documents.map((d, i) => ({
        fileKey: d.fileKey,
        sizeBytes: d.sizeBytes,
        mode: applied[i].mode,
        paper: applied[i].paper,
        fileName: sheetFileName({ number: d.number, title: d.title, voice: d.sheet.voice.name }),
      })),
    };
    await this.cache.set(jobKey(token), stored, PRINT_JOB_TTL_SECONDS);
    return {
      token,
      expiresAt: new Date(Date.now() + PRINT_JOB_TTL_SECONDS * 1000).toISOString(),
      documents: plan.documents.map((d, index) => ({
        index,
        scoreId: d.scoreId,
        number: d.number,
        title: d.title,
        voice: d.sheet.voice,
        pages: d.sheet.pageCount,
        mode: applied[index].mode,
        paper: applied[index].paper,
        copies: 1,
      })),
    };
  }

  async document(token: string, index: number): Promise<PrintDocumentFile> {
    const job = await this.cache.get<StoredPrintJob>(jobKey(token));
    const doc = job?.documents[index];
    if (!job || !doc) throw ProblemException.notFound();
    if (doc.sizeBytes > PRINT_DOCUMENT_MAX_BYTES) {
      throw new ProblemException(413, 'print-too-large', `Document of ${doc.sizeBytes} bytes exceeds the limit of ${PRINT_DOCUMENT_MAX_BYTES}`);
    }
    if (this.running >= MAX_PARALLEL_DOCUMENTS) throw new ProblemException(503, 'print-busy', 'Too many print documents are being prepared');
    this.running++;
    try {
      const source = await streamToBuffer(await readOrNotFound(this.storage, doc.fileKey, this.logger, `File ${doc.fileKey} missing in storage`));
      const paper = doc.paper ?? 'a4';
      const built = await buildSingleDocumentPdf(source, paper);
      await this.cache.set(jobKey(token), job, PRINT_JOB_TTL_SECONDS);
      return { bytes: built.bytes, fileName: doc.fileName, sides: sidesFor(doc.mode, built.orientation), media: mediaFor(paper) };
    } finally {
      this.running--;
    }
  }

  async closeJob(access: AccessContext, token: string): Promise<void> {
    const job = await this.cache.get<StoredPrintJob>(jobKey(token));
    if (!job) return;
    if (job.userId !== access.userId) throw ProblemException.notFound();
    await this.cache.delete(jobKey(token));
  }

  async setupEnsembles(access: AccessContext): Promise<PrintSetupEnsemblesResponse> {
    const ids = access.isAdmin || access.has('ensemble.edit') ? 'all' : access.ensemblesWith('ensemble.print-setup');
    return { items: await this.repo.activeEnsembles(ids) };
  }

  private async contextEnsemble(query: PrintQuery): Promise<string | null> {
    if (query.folderId) return (await this.repo.folder(query.folderId))?.ensembleId ?? null;
    if (query.eventId) return (await this.repo.event(query.eventId))?.ensembleId ?? null;
    return null;
  }
}

function canEditSetup(access: AccessContext, ensembleId: string): boolean {
  return access.has('ensemble.edit') || access.has('ensemble.print-setup', ensembleId);
}

function jobKey(token: string): string {
  return `print-job:${createHash('sha256').update(token).digest('hex')}`;
}

function scopeOf(q: PrintQuery): OutputScope {
  switch (q.scope) {
    case 'score':
      return { kind: 'score', scoreId: q.scoreId as string };
    case 'folder':
      return { kind: 'folder', folderId: q.folderId as string };
    case 'event':
      return { kind: 'event', eventId: q.eventId as string };
    case 'selection':
      return { kind: 'selection', scoreIds: q.scoreIds, folderId: q.folderId, eventId: q.eventId };
  }
}
