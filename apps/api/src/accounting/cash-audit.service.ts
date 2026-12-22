import { Inject, Injectable, Logger, StreamableFile } from '@nestjs/common';
import { dailyBalances, sanitizeFileName, type AskQuestionBody, type CashAuditResponse, type SetAuditBalanceBody } from '@vm-web/shared';
import { ZipArchive } from 'archiver';
import { once } from 'node:events';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { uniqueNames } from '../common/files/download-names';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DocumentService } from '../members-core/documents/document.service';
import { germanDate } from '../members-core/documents/text-layout';
import { FILE_STORAGE, type IFileStorage } from '../storage/file-storage';
import { AccountingAccessService } from './accounting-access.service';
import { AccountingReportService, printedEuro } from './accounting-report.service';
import { ACCOUNTING_TEXTS } from './accounting-texts';
import { AccountsRepository, type AccountChange, type AccountRow } from './accounts.repository';
import { CashAuditRepository } from './cash-audit.repository';
import { ClosingRepository } from './closing.repository';
import { ClosingService } from './closing.service';
import { EntriesService } from './entries.service';
import { ReceiptsRepository } from './receipts.repository';
import { ReceiptsService } from './receipts.service';
import { assetRow } from './report-engine';

const T = ACCOUNTING_TEXTS.audit;

@Injectable()
export class CashAuditService {
  private readonly logger = new Logger('CashAudit');

  constructor(
    @Inject(CashAuditRepository) private readonly repo: CashAuditRepository,
    @Inject(AccountsRepository) private readonly accounts: AccountsRepository,
    @Inject(ClosingRepository) private readonly closings: ClosingRepository,
    @Inject(ClosingService) private readonly closing: ClosingService,
    @Inject(EntriesService) private readonly entries: EntriesService,
    @Inject(AccountingReportService) private readonly reports: AccountingReportService,
    @Inject(ReceiptsRepository) private readonly receiptRows: ReceiptsRepository,
    @Inject(ReceiptsService) private readonly receipts: ReceiptsService,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
    @Inject(FILE_STORAGE) private readonly storage: IFileStorage,
  ) {}

  async overview(access: AccessContext, year: number): Promise<CashAuditResponse> {
    const { accounts, visible } = await this.accounting.visibility(access);
    const audited = auditedAccounts(accounts, year);
    const [audit, years, closedYears, auditors, counted, questions, changes] = await Promise.all([
      this.repo.audit(year),
      this.closing.years(),
      this.closings.closedYears(),
      this.repo.auditors(),
      this.repo.balances(year),
      this.repo.questions(year, visible),
      this.accounts.changes(audited.map((account) => account.id)),
    ]);
    const byAccount = new Map(counted.map((row) => [row.accountId, row]));
    const canAudit = access.has('accounting.audit') && !audit;
    const balances = audited.map((account) => {
      const own = changes.filter((change) => change.accountId === account.id);
      const row = byAccount.get(account.id);
      return {
        accountId: account.id,
        name: account.name,
        expectedCents: assetRow(account, own, year).endCents,
        wasNegative: wasNegativeIn(account, own, year),
        countedCents: row?.countedCents ?? null,
        receipt: row?.receiptId && row.fileName ? { id: row.receiptId, fileName: row.fileName } : null,
        checkedBy: row?.checkedBy ?? null,
      };
    });
    const yearClosed = closedYears.includes(year);
    return {
      year,
      years,
      status: audit ? 'finished' : 'open',
      finishedAt: audit?.finishedAt.toISOString() ?? null,
      finishedBy: audit?.finishedByName ?? null,
      yearClosed,
      auditors,
      balances,
      questions: questions.map((question) => ({
        id: question.id,
        status: question.resolvedAt ? 'done' : 'open',
        entry: { id: question.entryId, number: question.number, text: question.text, amountCents: question.amountCents },
        messages: question.messages.map((message) => ({ id: message.id, by: message.userName, at: message.createdAt.toISOString(), text: message.text })),
        canAnswer: !audit && !question.resolvedAt && mayAnswer(access, question.ensembleId),
      })),
      canAudit,
      canFinish: canAudit && yearClosed && balances.every((row) => row.countedCents !== null) && questions.every((question) => question.resolvedAt),
    };
  }

  async setBalance(access: AccessContext, user: AccessUser, body: SetAuditBalanceBody): Promise<void> {
    if (body.receiptId) await this.receipts.assertVisible(access, body.receiptId);
    await this.repo.setBalance(body, user);
  }

  ask(user: AccessUser, body: AskQuestionBody): Promise<void> {
    return this.repo.ask(body, user);
  }

  async answer(access: AccessContext, user: AccessUser, questionId: string, text: string): Promise<void> {
    const ensembleId = await this.repo.questionEnsemble(questionId);
    if (!ensembleId || !mayAnswer(access, ensembleId)) throw ProblemException.notFound();
    await this.repo.answer(questionId, text, user);
  }

  resolve(questionId: string): Promise<void> {
    return this.repo.resolve(questionId);
  }

  async finish(access: AccessContext, user: AccessUser, year: number): Promise<void> {
    const { accounts } = await this.accounting.visibility(access);
    await this.repo.finish(year, auditedAccounts(accounts, year).map((account) => account.id), user);
  }

  async export(access: AccessContext, year: number): Promise<StreamableFile> {
    const [journal, report, protocol, receipts, proofs] = await Promise.all([
      this.entries.journal(access, { year }),
      this.reports.report(access, { year }),
      this.protocol(access, year),
      this.receiptRows.filesOfYear(year),
      this.receiptRows.proofsOfYear(year),
    ]);
    const names = [...receipts.map((file) => `${T.receipts}/${sanitizeFileName(file.number)} ${file.fileName}`), ...proofs.map((file) => `${T.proofs}/${file.fileName}`)];
    const files = [...receipts, ...proofs];
    const unique = uniqueNames(names);
    const archive = new ZipArchive({ store: true });
    archive.append(Buffer.from(journal.csv, 'utf8'), { name: journal.fileName });
    archive.append(await this.reports.pdf(report), { name: `${ACCOUNTING_TEXTS.report.file(year)}.pdf` });
    archive.append(protocol, { name: `${T.file(year)}.pdf` });
    void (async () => {
      try {
        for (const [index, file] of files.entries()) {
          const stream = await this.storage.read(file.fileKey).catch(() => null);
          if (!stream) {
            this.logger.error(`File ${file.fileKey} missing in storage, left out of the audit export`);
            continue;
          }
          const written = once(archive, 'entry');
          archive.append(stream, { name: unique[index] });
          await written;
        }
        await archive.finalize();
      } catch (error) {
        archive.destroy(error as Error);
      }
    })();
    return new StreamableFile(archive, { type: 'application/zip', disposition: `attachment; filename="${T.file(year)}.zip"` });
  }

  private async protocol(access: AccessContext, year: number): Promise<Buffer> {
    const [audit, chain] = await Promise.all([this.overview(access, year), this.closings.verifyChain()]);
    const state = audit.finishedBy && audit.finishedAt ? T.finished(audit.finishedBy, germanDate(audit.finishedAt.slice(0, 10))) : T.open;
    const pdf = await this.documents.pdf({
      title: T.title(year),
      createdOn: this.accounting.today(),
      blocks: [
        { kind: 'paragraph', text: state },
        { kind: 'heading', text: T.auditors },
        { kind: 'paragraph', text: audit.auditors.map((auditor) => auditor.name).join(', ') || '–' },
        { kind: 'heading', text: T.chain },
        { kind: 'paragraph', text: chain.intact ? T.intact(chain.length) : T.broken(chain.brokenAt) },
        { kind: 'heading', text: T.balances },
        {
          kind: 'table',
          columns: T.balanceColumns,
          widths: [2, 1.2, 1.2, 1.2, 2],
          rows: audit.balances.map((row) => [
            row.name,
            printedEuro(row.expectedCents),
            row.countedCents === null ? '' : printedEuro(row.countedCents),
            row.countedCents === null ? '' : printedEuro(row.countedCents - row.expectedCents),
            row.receipt?.fileName ?? '',
          ]),
        },
        ...(audit.questions.length
          ? [
              { kind: 'heading' as const, text: T.questions },
              { kind: 'table' as const, columns: T.questionColumns, widths: [1.2, 1.2, 4], rows: audit.questions.flatMap((question) => question.messages.map((message) => [question.entry.number, message.by, message.text])) },
            ]
          : []),
      ],
    });
    return Buffer.from(pdf);
  }
}

const mayAnswer = (access: AccessContext, ensembleId: string): boolean => access.has('accounting.audit') || access.has('accounting.book', ensembleId);

const auditedAccounts = (accounts: readonly AccountRow[], year: number): AccountRow[] => accounts.filter((account) => account.openingOn <= `${year}-12-31`);

function wasNegativeIn(account: AccountRow, changes: readonly AccountChange[], year: number): boolean {
  const { startCents } = assetRow(account, changes, year);
  const inYear = changes.filter((change) => change.date.startsWith(`${year}-`));
  return startCents < 0 || dailyBalances(startCents, inYear).some((day) => day.balanceCents < 0);
}
