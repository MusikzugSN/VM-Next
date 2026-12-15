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
import { buildMarchBlockPdf, cutAndStack, marchCards, marchCardsFor, marchDuplex, type MarchBlock } from './march-layout';
import { buildSingleDocumentPdf, mediaFor, printRoute, sheetsFor, sidesFor } from './print-layout';

const MAX_PARALLEL_DOCUMENTS = 2;

interface StoredPrintJob {
  userId: string;
  layout?: PrintLayout;
  documents: { fileKey: string; sizeBytes: number; mode: PrintMode; paper: PaperFormat; fileName: string }[];
  march?: { duplex: boolean; blocks: MarchBlock[] };
}

interface MarchLayout {
  cards: number;
  sheets: number;
  duplex: boolean;
  blocks: MarchBlock[];
}

function marchLayout(documents: readonly { pages: number; mode: PrintMode }[]): MarchLayout {
  const cards = marchCards(documents);
  const blocks = cutAndStack(cards);
  return { cards: cards.length, sheets: blocks.reduce((sum, b) => sum + b.sheets.length, 0), duplex: marchDuplex(documents), blocks };
}

function outputPages(layout: MarchLayout): number {
  return layout.sheets * (layout.duplex ? 2 : 1);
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
    const march = query.layout === 'march';
    const documents = plan.documents.map((d) => {
      const rule = printRuleFor(d.sheet.pageCount, effective.rules);
      const mode = rule.mode;
      const paper = march ? 'a4' : rule.paper;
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
        cards: marchCardsFor(d.sheet.pageCount, mode),
      };
    });
    const layout = march ? marchLayout(documents) : null;
    const totalPages = layout ? outputPages(layout) : documents.reduce((sum, d) => sum + d.pages, 0);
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
        duplex: layout.duplex,
        card: { widthMm: MARCH_CARD_MM.width, heightMm: MARCH_CARD_MM.height },
      },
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
    const { rules } = await this.printRules.effective(await this.contextEnsemble(query));
    const march = query.layout === 'march';
    const applied = plan.documents.map((d) => {
      const rule = printRuleFor(d.sheet.pageCount, rules);
      return { mode: rule.mode, paper: march ? ('a4' as const) : rule.paper, pages: d.sheet.pageCount };
    });
    const layout = march ? marchLayout(applied) : null;
    const totalPages = layout ? outputPages(layout) : applied.reduce((sum, d) => sum + d.pages, 0);
    if (totalPages > PRINT_MAX_PAGES) {
      throw new ProblemException(413, 'print-too-large', `Print job of ${totalPages} pages exceeds the limit of ${PRINT_MAX_PAGES}`);
    }
    const token = randomBytes(32).toString('base64url');
    const stored: StoredPrintJob = {
      userId: access.userId,
      layout: query.layout,
      documents: plan.documents.map((d, i) => ({
        fileKey: d.fileKey,
        sizeBytes: d.sizeBytes,
        mode: applied[i].mode,
        paper: applied[i].paper,
        fileName: sheetFileName({ number: d.number, title: d.title, voice: d.sheet.voice.name }),
      })),
      march: layout ? { duplex: layout.duplex, blocks: layout.blocks } : undefined,
    };
    await this.cache.set(jobKey(token), stored, PRINT_JOB_TTL_SECONDS);
    const documents: PrintJobDocument[] = layout
      ? layout.blocks.map((block, index) => ({
          kind: 'march-block',
          index,
          block: index + 1,
          firstSheet: block.firstSheet,
          lastSheet: block.firstSheet + block.sheets.length - 1,
          cards: block.sheets.reduce((sum, s) => sum + (s.top ? 1 : 0) + (s.bottom ? 1 : 0), 0),
          pages: block.sheets.length * (layout.duplex ? 2 : 1),
          mode: layout.duplex ? 'duplex' : 'simplex',
          paper: 'a4',
          copies: 1,
        }))
      : plan.documents.map((d, index) => ({
          kind: 'piece',
          index,
          scoreId: d.scoreId,
          number: d.number,
          title: d.title,
          voice: d.sheet.voice,
          pages: d.sheet.pageCount,
          mode: applied[index].mode,
          paper: applied[index].paper,
          copies: 1,
        }));
    return {
      token,
      layout: query.layout,
      expiresAt: new Date(Date.now() + PRINT_JOB_TTL_SECONDS * 1000).toISOString(),
      documents,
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

  private async marchBlock(token: string, job: StoredPrintJob, march: { duplex: boolean; blocks: MarchBlock[] }, index: number): Promise<PrintDocumentFile> {
    const block = march.blocks[index];
    if (!block) throw ProblemException.notFound();
    const used = [...new Set(block.sheets.flatMap((s) => [s.top, s.bottom]).flatMap((c) => (c ? [c.document] : [])))];
    assertSize(used.reduce((sum, i) => sum + job.documents[i].sizeBytes, 0));
    return this.limited(async () => {
      const sources = new Map<number, Uint8Array>();
      for (const i of used) sources.set(i, await this.read(job.documents[i].fileKey));
      const built = await buildMarchBlockPdf(block, sources, march.duplex);
      await this.cache.set(jobKey(token), job, PRINT_JOB_TTL_SECONDS);
      const lastSheet = block.firstSheet + block.sheets.length - 1;
      return {
        bytes: built.bytes,
        fileName: `marschbuch-${block.firstSheet}-${lastSheet}.pdf`,
        sides: march.duplex ? 'two-sided-long-edge' : 'one-sided',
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
