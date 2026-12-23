import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import { formatEuro, type AccountingOverviewResponse, type AccountingReportExportQuery, type AccountingReportQuery, type AccountingReportResponse } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DocumentService, type DocumentBlock } from '../members-core/documents/document.service';
import { AccountingAccessService } from './accounting-access.service';
import { AccountingReportsRepository } from './accounting-reports.repository';
import { ACCOUNTING_TEXTS } from './accounting-texts';
import { AccountsRepository } from './accounts.repository';
import { AccountsService } from './accounts.service';
import { CashAuditRepository } from './cash-audit.repository';
import { ClaimsService } from './claims.service';
import { ClosingRepository } from './closing.repository';
import { ClosingService } from './closing.service';
import { EntriesRepository } from './entries.repository';
import { EntriesService } from './entries.service';
import { MasterDataRepository } from './master-data.repository';
import { ReceiptsRepository } from './receipts.repository';
import { assetRow, resultOf, sphereResults, type Result } from './report-engine';

const T = ACCOUNTING_TEXTS.report;
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const LATEST_ENTRIES = 5;

interface Table {
  heading: string;
  columns: readonly string[];
  rows: readonly (readonly (string | Cents)[])[];
  widths: readonly number[];
}

class Cents {
  constructor(readonly value: number) {}
}

const money = (...cents: number[]) => cents.map((value) => new Cents(value));

@Injectable()
export class AccountingReportService {
  constructor(
    @Inject(AccountingReportsRepository) private readonly repo: AccountingReportsRepository,
    @Inject(AccountsRepository) private readonly accountRows: AccountsRepository,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(EntriesRepository) private readonly entryRows: EntriesRepository,
    @Inject(EntriesService) private readonly entries: EntriesService,
    @Inject(ReceiptsRepository) private readonly receipts: ReceiptsRepository,
    @Inject(CashAuditRepository) private readonly audits: CashAuditRepository,
    @Inject(ClaimsService) private readonly claims: ClaimsService,
    @Inject(ClosingRepository) private readonly closings: ClosingRepository,
    @Inject(ClosingService) private readonly closing: ClosingService,
    @Inject(MasterDataRepository) private readonly master: MasterDataRepository,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
  ) {}

  async overview(access: AccessContext): Promise<AccountingOverviewResponse> {
    const { accounts, visible, complete } = await this.accounting.visibility(access);
    const year = Number(this.accounting.today().slice(0, 4));
    const [figures, tax, counts, openReceipts, openQuestions, openClaims, openMonth, described, latest] = await Promise.all([
      this.repo.figures(visible),
      this.master.tax(),
      this.entryRows.counts(visible),
      this.accounting.receiptScope(access).then((scope) => this.receipts.openCount(scope)),
      this.audits.openQuestions(visible),
      this.claims.openCount(access),
      this.closings.nextToClose(),
      this.accounts.describe(access, accounts.filter((account) => !account.archived)),
      this.entries.latest(access, LATEST_ENTRIES),
    ]);
    const current = figures.filter((figure) => figure.year === year);
    const business = resultOf(current.filter((figure) => figure.sphere === 'business'));
    return {
      year,
      openMonth,
      accounts: described,
      complete,
      drafts: counts.drafts,
      openReceipts,
      withoutReceipt: counts.withoutReceipt,
      openQuestions,
      openClaims,
      business: complete ? { incomeCents: business.incomeCents, limitCents: tax.businessLimitCents, warnCents: tax.businessWarnCents } : null,
      totals: resultOf(current),
      latest,
    };
  }

  async report(access: AccessContext, { year, ensembleId }: AccountingReportQuery): Promise<AccountingReportResponse> {
    const all = await this.accounting.visibility(access);
    const { accounts, visible } = ensembleId ? await this.accounting.visibility(access, ensembleId) : all;
    if (ensembleId && !accounts.length) throw ProblemException.notFound();
    const [figures, changes, years, closedYears, areas, projects] = await Promise.all([
      this.repo.figures(visible),
      this.accountRows.changes(accounts.map((account) => account.id)),
      this.closing.years(),
      this.closings.closedYears(),
      this.master.areas(),
      this.master.projects(),
    ]);
    const current = figures.filter((figure) => figure.year === year);
    const assets = accounts
      .map((account) => ({ id: account.id, name: account.name, ...assetRow(account, changes.filter((change) => change.accountId === account.id), year) }))
      .filter((row, index) => accounts[index].openingOn <= `${year}-12-31` && (!accounts[index].archived || row.startCents !== 0 || row.endCents !== 0));
    const { spheres, total } = sphereResults(figures, year);
    const startCents = assets.reduce((sum, row) => sum + row.startCents, 0);
    const endCents = assets.reduce((sum, row) => sum + row.endCents, 0);
    const names = new Map(all.accounts.map((account) => [account.ensembleId, account.ensembleName]));
    return {
      year,
      years,
      ensembles: [...names].map(([id, name]) => ({ id, name })),
      complete: all.complete && !ensembleId,
      provisional: !closedYears.includes(year),
      spheres,
      total,
      assets,
      assetsTotal: { startCents, endCents, transfersCents: endCents - startCents - total.resultCents },
      areas: [...areas.map(({ id, name }) => ({ id, name })), { id: null, name: null }]
        .filter((area) => current.some((figure) => figure.areaId === area.id))
        .map((area) => ({ ...area, ...resultOf(current.filter((figure) => figure.areaId === area.id)) })),
      projects: projects
        .filter((project) => figures.some((figure) => figure.projectId === project.id))
        .map(({ id, name, ensemble, finished }) => ({ id, name, ensemble: ensemble?.name ?? null, finished, ...resultOf(figures.filter((figure) => figure.projectId === id)) })),
    };
  }

  async export(access: AccessContext, query: AccountingReportExportQuery): Promise<StreamableFile> {
    const report = await this.report(access, query);
    const file = T.file(query.year);
    if (query.format === 'pdf') return new StreamableFile(await this.pdf(report), { type: 'application/pdf', disposition: `attachment; filename="${file}.pdf"` });
    const sheets = tables(report).map((table) => ({
      name: table.heading,
      columns: table.columns.map((header, index) => ({ header, width: table.widths[index] * 12 })),
      rows: table.rows.map((row) => row.map((cell) => (cell instanceof Cents ? cell.value / 100 : cell))),
    }));
    return new StreamableFile(await this.documents.xlsx(sheets), { type: XLSX_TYPE, disposition: `attachment; filename="${file}.xlsx"` });
  }

  async pdf(report: AccountingReportResponse): Promise<Buffer> {
    const notes = [...(report.provisional ? [T.provisional] : []), ...(report.complete ? [] : [T.incomplete])];
    const blocks: DocumentBlock[] = [
      ...notes.map((text) => ({ kind: 'paragraph' as const, text })),
      ...tables(report).flatMap((table) => [
        { kind: 'heading' as const, text: table.heading },
        { kind: 'table' as const, columns: table.columns, widths: table.widths, rows: table.rows.map((row) => row.map((cell) => (cell instanceof Cents ? printedEuro(cell.value) : cell))) },
      ]),
    ];
    return Buffer.from(await this.documents.pdf({ title: T.title(report.year), createdOn: this.accounting.today(), blocks }));
  }
}

export const printedEuro = (cents: number): string => formatEuro(cents).replace('−', '-');

function tables(report: AccountingReportResponse): Table[] {
  const sphere = (key: AccountingReportResponse['spheres'][number]['sphere']) => (key ? ACCOUNTING_TEXTS.spheres[key] : ACCOUNTING_TEXTS.unassigned);
  const result = (row: Result) => money(row.incomeCents, row.expenseCents, row.resultCents);
  const { startCents, endCents, transfersCents } = report.assetsTotal;
  const all: Table[] = [
    {
      heading: T.title(report.year),
      columns: T.result,
      widths: [3, 1.4, 1.4, 1.4, 1.4],
      rows: [...report.spheres.map((row) => [sphere(row.sphere), ...result(row), ...money(row.previousCents)]), [T.total, ...result(report.total), ...money(report.total.previousCents)]],
    },
    { heading: T.categories, columns: T.categoryColumns, widths: [2, 2, 1], rows: report.spheres.flatMap((row) => row.categories.map((category) => [sphere(row.sphere), category.name, ...money(category.amountCents)])) },
    {
      heading: T.assets,
      columns: T.assetColumns,
      widths: [3, 1.4, 1.4],
      rows: [...report.assets.map((row) => [row.name, ...money(row.startCents, row.endCents)]), ...(transfersCents ? [[T.transfers, '', ...money(transfersCents)]] : []), [T.total, ...money(startCents, endCents)]],
    },
    { heading: T.areas, columns: T.partColumns, widths: [3, 1.4, 1.4, 1.4], rows: report.areas.map((row) => [row.name ?? ACCOUNTING_TEXTS.unassigned, ...result(row)]) },
    { heading: T.projects, columns: T.partColumns, widths: [3, 1.4, 1.4, 1.4], rows: report.projects.map((row) => [row.name, ...result(row)]) },
  ];
  return all.filter((table) => table.rows.length);
}
