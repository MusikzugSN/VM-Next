import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PRINT_DOCUMENT_MAX_BYTES,
  PRINT_JOB_TTL_SECONDS,
  MARCH_CARD_MM,
  PRINT_MAX_PAGES,
  printRuleFor,
  type PrintJobDocument,
  type PrintLayout,
  type PaperFormat,
  type PrintJobResponse,
  type PrintMedia,
  type PrintMode,
  type PrintPlanResponse,
  type PrintQuery,
  type PrintSides,
  type PrintSetupEnsemblesResponse,
  type Ref,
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
import { OutputService, type OutputScope, type OutputVoices } from './output.service';
import { buildMarchBlockPdf, cutAndStack, marchCards, type MarchBlock } from './march-layout';
import { buildSingleDocumentPdf, mediaFor, printRoute, sheetsFor, sidesFor } from './print-layout';

const MAX_PARALLEL_DOCUMENTS = 2;

interface StoredPrintJob {
  userId: string;
  layout?: PrintLayout;
  documents: {
    fileKey: string;
    sizeBytes: number;
    mode: PrintMode;
    paper: PaperFormat;
    fileName: string;
  }[];
  march?: { blocks: MarchBlock[] };
}

interface MarchLayout {
  cards: number;
  sheets: number;
  blocks: MarchBlock[];
}

function marchLayout(documents: readonly { pages: number }[]): MarchLayout {
  const cards = marchCards(documents);
  const blocks = cutAndStack(cards);
  return { cards: cards.length, sheets: blocks.reduce((sum, b) => sum + b.sheets.length, 0), blocks };
}

function outputPages(layout: MarchLayout): number {
  return layout.sheets;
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
    const { plan, effective, context, documents, layout, totalPages } = await this.prepare(access, query);
    const setupEnsembleId = context ?? (await this.repo.rootEnsembleId());
    const { browserPrintPageLimit } = await this.settings.get();
    return {
      totalPages,
      pageLimit: browserPrintPageLimit,
      route: printRoute(totalPages, browserPrintPageLimit),
      layout: query.layout,
      march: layout && {
        cards: layout.cards,
        sheets: layout.sheets,
        blocks: layout.blocks.length,
        card: { widthMm: MARCH_CARD_MM.width, heightMm: MARCH_CARD_MM.height },
      },
      rules: { source: effective.source, items: effective.rules },
      lineup: plan.lineup,
      canEditSetup: !!setupEnsembleId && canEditSetup(access, setupEnsembleId),
      setupEnsembleId,
      documents: documents.map((d) => ({
        scoreId: d.scoreId,
        number: d.number,
        title: d.title,
        voice: d.sheet.voice,
        kind: d.sheet.kind,
        pages: d.sheet.pageCount,
        mode: d.mode,
        paper: d.paper,
        sheets: sheetsFor(d.sheet.pageCount, d.mode),
        cards: d.sheet.pageCount,
        copies: d.copies,
      })),
      missing: plan.missing.map(({ entry, voice }) => ({
        scoreId: entry.scoreId,
        number: entry.number,
        title: entry.title,
        voice,
      })),
    };
  }

  async createJob(access: AccessContext, query: PrintQuery): Promise<PrintJobResponse> {
    const { documents, layout, totalPages } = await this.prepare(access, query);
    if (!documents.length) throw ProblemException.notFound('Nothing to print');
    if (totalPages > PRINT_MAX_PAGES) {
      throw new ProblemException(413, 'print-too-large', `Print job of ${totalPages} pages exceeds the limit of ${PRINT_MAX_PAGES}`);
    }
    const token = randomBytes(32).toString('base64url');
    const stored: StoredPrintJob = {
      userId: access.userId,
      layout: query.layout,
      documents: documents.map((d) => ({
        fileKey: d.fileKey,
        sizeBytes: d.sizeBytes,
        mode: d.mode,
        paper: d.paper,
        fileName: sheetFileName({
          number: d.number,
          title: d.title,
          voice: d.sheet.voice.name,
        }),
      })),
      march: layout ? { blocks: layout.blocks } : undefined,
    };
    await this.cache.set(jobKey(token), stored, PRINT_JOB_TTL_SECONDS);
    const jobDocuments: PrintJobDocument[] = layout
      ? layout.blocks.map((block, index) => ({
          kind: 'march-block',
          index,
          block: index + 1,
          firstSheet: block.firstSheet,
          lastSheet: block.firstSheet + block.sheets.length - 1,
          cards: block.sheets.reduce((sum, s) => sum + (s.top ? 1 : 0) + (s.bottom ? 1 : 0), 0),
          pages: block.sheets.length,
          mode: 'simplex',
          paper: 'a4',
          copies: 1,
        }))
      : documents.map((d, index) => ({
          kind: 'piece',
          index,
          scoreId: d.scoreId,
          number: d.number,
          title: d.title,
          voice: d.sheet.voice,
          pages: d.sheet.pageCount,
          mode: d.mode,
          paper: d.paper,
          copies: d.copies,
        }));
    return {
      token,
      layout: query.layout,
      expiresAt: new Date(Date.now() + PRINT_JOB_TTL_SECONDS * 1000).toISOString(),
      documents: jobDocuments,
    };
  }

  async document(token: string, index: number): Promise<PrintDocumentFile> {
    const job = await this.cache.get<StoredPrintJob>(jobKey(token));
    if (!job) throw ProblemException.notFound();
    if (job.march) return this.marchBlock(token, job, job.march, index);
    const doc = job.documents[index];
    if (!doc) throw ProblemException.notFound();
    assertSize(doc.sizeBytes);
    return this.limited(async () => {
      const source = await this.read(doc.fileKey);
      const paper = doc.paper ?? 'a4';
      const built = await buildSingleDocumentPdf(source, paper);
      await this.cache.set(jobKey(token), job, PRINT_JOB_TTL_SECONDS);
      return { bytes: built.bytes, fileName: doc.fileName, sides: sidesFor(doc.mode, built.orientation), media: mediaFor(paper) };
    });
  }

  private async marchBlock(token: string, job: StoredPrintJob, march: { blocks: MarchBlock[] }, index: number): Promise<PrintDocumentFile> {
    const block = march.blocks[index];
    if (!block) throw ProblemException.notFound();
    const used = [...new Set(block.sheets.flatMap((s) => [s.top, s.bottom]).flatMap((c) => (c ? [c.document] : [])))];
    assertSize(used.reduce((sum, i) => sum + job.documents[i].sizeBytes, 0));
    return this.limited(async () => {
      const sources = new Map<number, Uint8Array>();
      for (const i of used) sources.set(i, await this.read(job.documents[i].fileKey));
      const built = await buildMarchBlockPdf(block, sources);
      await this.cache.set(jobKey(token), job, PRINT_JOB_TTL_SECONDS);
      const lastSheet = block.firstSheet + block.sheets.length - 1;
      return {
        bytes: built.bytes,
        fileName: `marschbuch-${block.firstSheet}-${lastSheet}.pdf`,
        sides: 'one-sided',
        media: 'A4',
      };
    });
  }

  private async limited<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_PARALLEL_DOCUMENTS) throw new ProblemException(503, 'print-busy', 'Too many print documents are being prepared');
    this.running++;
    try {
      return await work();
    } finally {
      this.running--;
    }
  }

  private async read(fileKey: string): Promise<Uint8Array> {
    return streamToBuffer(await readOrNotFound(this.storage, fileKey, this.logger, `File ${fileKey} missing in storage`));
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

  private async prepare(access: AccessContext, query: PrintQuery) {
    const context = await this.contextEnsemble(query);
    const lineupEnsemble = query.voiceSet === 'lineup' ? await this.lineupEnsemble(access, context, query.ensembleId) : null;
    const voices: OutputVoices = lineupEnsemble
      ? {
          kind: 'lineup',
          ensemble: lineupEnsemble,
          copies: new Map(query.copies.map((c) => [c.voiceId, c.copies])),
        }
      : { kind: 'chosen', voiceIds: query.voiceId };
    const plan = await this.output.plan(access, 'print', scopeOf(query), voices, query.substitutes);
    const rulesEnsemble = lineupEnsemble?.id ?? context;
    const effective = await this.printRules.effective(rulesEnsemble);
    const march = query.layout === 'march';
    const documents = (march ? plan.documents.flatMap((d) => Array.from({ length: d.copies }, () => ({ ...d, copies: 1 }))) : plan.documents).map((d) => {
      const rule = printRuleFor(d.sheet.pageCount, effective.rules);
      return {
        ...d,
        mode: march ? ('simplex' as const) : rule.mode,
        paper: march ? ('a4' as const) : rule.paper,
      };
    });
    const layout = march ? marchLayout(documents.map((d) => ({ pages: d.sheet.pageCount }))) : null;
    const totalPages = layout ? outputPages(layout) : documents.reduce((sum, d) => sum + d.sheet.pageCount * d.copies, 0);
    return {
      plan,
      effective,
      context: rulesEnsemble,
      documents,
      layout,
      totalPages,
    };
  }

  private async lineupEnsemble(access: AccessContext, context: string | null, requested: string | undefined): Promise<Ref> {
    if (!context && requested && !mayChooseLineup(access, requested)) throw ProblemException.notFound('Unknown ensemble');
    const id = context ?? requested ?? (await this.settings.get()).defaultEnsembleId ?? (await this.repo.rootEnsembleId());
    const ensemble = id ? await this.repo.activeEnsemble(id) : undefined;
    if (!ensemble) throw ProblemException.notFound('Unknown ensemble');
    return ensemble;
  }

  private async contextEnsemble(query: PrintQuery): Promise<string | null> {
    if (query.folderId) return (await this.repo.folder(query.folderId))?.ensembleId ?? null;
    if (query.eventId) return (await this.repo.event(query.eventId))?.ensembleId ?? null;
    return null;
  }
}

function assertSize(sizeBytes: number): void {
  if (sizeBytes > PRINT_DOCUMENT_MAX_BYTES) {
    throw new ProblemException(413, 'print-too-large', `Document of ${sizeBytes} bytes exceeds the limit of ${PRINT_DOCUMENT_MAX_BYTES}`);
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

function mayChooseLineup(access: AccessContext, ensembleId: string): boolean {
  return (
    access.isAdmin ||
    access.has('score.view') ||
    access.has('ensemble.view') ||
    access.has('ensemble.print-setup', ensembleId) ||
    access.memberEnsembleIds().includes(ensembleId)
  );
}
