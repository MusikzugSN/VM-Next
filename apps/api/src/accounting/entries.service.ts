import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import {
  type AccountingNavCountsResponse,
  type AccountingOptionsResponse,
  type AccountingReportQuery,
  type CreateEntryBody,
  type EntriesQuery,
  type EntriesResponse,
  type EntryDetailsResponse,
  type EntryRow,
  type ReverseEntryBody,
  type UpdateEntryBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AccountingAccessService } from './accounting-access.service';
import { hasAccounting } from './accounting-scope';
import { AccountsRepository } from './accounts.repository';
import { namedEnsembles } from './accounts.service';
import { ClaimMailsService } from './claim-mails.service';
import { ClaimsService } from './claims.service';
import { EntriesRepository, type EntryListRow, type SplitRow } from './entries.repository';
import { journalCsv } from './journal-csv';
import { MasterDataRepository } from './master-data.repository';
import { PostingRepository } from './posting.repository';
import { ReceiptsRepository } from './receipts.repository';
import { ReceiptsService } from './receipts.service';

@Injectable()
export class EntriesService {
  constructor(
    @Inject(EntriesRepository) private readonly repo: EntriesRepository,
    @Inject(PostingRepository) private readonly posting: PostingRepository,
    @Inject(AccountsRepository) private readonly accounts: AccountsRepository,
    @Inject(MasterDataRepository) private readonly master: MasterDataRepository,
    @Inject(ReceiptsRepository) private readonly receiptRows: ReceiptsRepository,
    @Inject(ReceiptsService) private readonly receipts: ReceiptsService,
    @Inject(ClaimsService) private readonly claims: ClaimsService,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
    @Inject(ClaimMailsService) private readonly claimMails: ClaimMailsService,
  ) {}

  async navCounts(access: AccessContext): Promise<AccountingNavCountsResponse> {
    const canClaim = (await this.claims.ensembles(access)).length > 0;
    if (!hasAccounting(access)) return { drafts: 0, openReceipts: 0, openClaims: 0, canClaim };
    const scope = await this.accounting.receiptScope(access);
    const [{ drafts }, openReceipts, openClaims] = await Promise.all([this.repo.counts(scope.accounts), this.receiptRows.openCount(scope), this.claims.openCount(access)]);
    return { drafts, openReceipts, openClaims, canClaim };
  }

  async options(access: AccessContext): Promise<AccountingOptionsResponse> {
    const { accounts, visible } = await this.accounting.visibility(access);
    const [closedThrough, tax, categories, areas, projects, contacts] = await Promise.all([
      this.accounts.closedThrough(),
      this.master.tax(),
      this.master.categories(),
      this.master.areas(),
      this.master.projects(),
      this.repo.contacts(visible),
    ]);
    return {
      today: this.accounting.today(),
      closedThrough,
      smallBusiness: tax.smallBusiness,
      accounts: accounts.map((account) => ({
        id: account.id,
        name: account.name,
        ensemble: { id: account.ensembleId, name: account.ensembleName },
        canBook: access.has('accounting.book', account.ensembleId),
        openingOn: account.openingOn,
        archived: account.archived,
      })),
      categories,
      areas,
      projects,
      contacts,
      receiptEnsembles: namedEnsembles(access, access.ensemblesWith('accounting.receipts')),
    };
  }

  async list(access: AccessContext, query: EntriesQuery): Promise<EntriesResponse> {
    const { visible } = await this.accounting.visibility(access);
    const [rows, total, counts] = await Promise.all([
      this.repo.list(visible, query, decodeCursor(query.cursor, 2)),
      this.repo.total(visible, query),
      this.repo.counts(visible),
    ]);
    const splits = await this.repo.splitsOf(rows.map((row) => row.id));
    return { ...toPage(rows, query.limit, (row) => [row.bookedOn, row.id], (row) => toEntryRow(row, splits.get(row.id) ?? [])), total, counts };
  }

  async details(access: AccessContext, entryId: string): Promise<EntryDetailsResponse> {
    const { accounts, visible } = await this.accounting.visibility(access);
    const found = await this.repo.find(visible, entryId);
    if (!found) throw ProblemException.notFound();
    const { entry } = found;
    const sealed = new Map(found.links.map((link) => [link.receiptId, link.sealed]));
    const receipts = await this.receipts.byIds(access, [...sealed.keys()]);
    const mayBook = (id: string | null) => !id || accounts.some((account) => account.id === id && access.has('accounting.book', account.ensembleId));
    const reference = (row: { id: string; number: string | null } | null) => (row?.number ? { id: row.id, number: row.number } : null);
    return {
      id: entry.id,
      kind: entry.kind,
      status: entry.status,
      number: entry.number,
      accountId: entry.accountId,
      counterAccountId: entry.counterAccountId,
      bookedOn: entry.bookedOn,
      amountCents: entry.amountCents,
      text: entry.text,
      contact: entry.contact,
      splits: found.splits.map((split) => ({
        amountCents: split.amountCents,
        categoryId: split.categoryId,
        sphere: split.sphere,
        vatRate: split.vatRate as 0 | 7 | 19,
        areaId: split.areaId,
        projectId: split.projectId,
      })),
      receipts: receipts.map((receipt) => ({ ...receipt, sealed: sealed.get(receipt.id) ?? false })),
      reverses: reference(found.reverses),
      reversedBy: reference(found.reversedBy),
      claim: await this.claims.ofEntry(entryId),
      canEdit: mayBook(entry.accountId) && mayBook(entry.counterAccountId),
      log: found.log.map((row) => ({ action: row.action as EntryDetailsResponse['log'][number]['action'], by: row.by, at: row.at.toISOString() })),
    };
  }

  async create(access: AccessContext, user: AccessUser, body: CreateEntryBody): Promise<{ id: string }> {
    return { id: await this.posting.create(body, this.accounting.booking(access, user)) };
  }

  async createFromReceipt(access: AccessContext, user: AccessUser, receiptId: string, accountId: string): Promise<{ id: string }> {
    await this.receipts.assertVisible(access, receiptId);
    return { id: await this.posting.createFromReceipt(receiptId, accountId, this.accounting.booking(access, user)) };
  }

  update(access: AccessContext, user: AccessUser, entryId: string, body: UpdateEntryBody): Promise<void> {
    return this.posting.update(entryId, body, this.accounting.booking(access, user));
  }

  remove(access: AccessContext, user: AccessUser, entryId: string): Promise<void> {
    return this.posting.remove(entryId, this.accounting.booking(access, user));
  }

  async post(access: AccessContext, user: AccessUser, entryId: string): Promise<void> {
    await this.posting.post(entryId, this.accounting.booking(access, user));
    this.claimMails.posted(entryId, user.id);
  }

  async reverse(access: AccessContext, user: AccessUser, entryId: string, body: ReverseEntryBody): Promise<{ id: string }> {
    return { id: await this.posting.reverse(entryId, body, this.accounting.booking(access, user)) };
  }

  async linkReceipt(access: AccessContext, user: AccessUser, entryId: string, receiptId: string): Promise<void> {
    await this.receipts.assertVisible(access, receiptId);
    await this.posting.linkReceipt(entryId, receiptId, this.accounting.booking(access, user));
  }

  unlinkReceipt(access: AccessContext, user: AccessUser, entryId: string, receiptId: string): Promise<void> {
    return this.posting.unlinkReceipt(entryId, receiptId, this.accounting.booking(access, user));
  }

  async latest(access: AccessContext, limit: number): Promise<EntryRow[]> {
    const { visible } = await this.accounting.visibility(access);
    const rows = (await this.repo.list(visible, { view: 'all', sort: 'newest', limit })).slice(0, limit);
    const splits = await this.repo.splitsOf(rows.map((row) => row.id));
    return rows.map((row) => toEntryRow(row, splits.get(row.id) ?? []));
  }

  async journal(access: AccessContext, query: AccountingReportQuery): Promise<{ csv: string; fileName: string }> {
    const { accounts, visible } = await this.accounting.visibility(access, query.ensembleId);
    if (!accounts.length) throw ProblemException.notFound();
    const rows = await this.repo.journal(visible, query);
    const ids = rows.map((row) => row.id);
    const [splits, receipts] = await Promise.all([this.repo.splitsOf(ids), this.repo.receiptNamesOf(ids)]);
    return { csv: journalCsv(rows, splits, receipts), fileName: `buchungen-${query.year}.csv` };
  }

  async journalFile(access: AccessContext, query: AccountingReportQuery): Promise<StreamableFile> {
    const { csv, fileName } = await this.journal(access, query);
    return new StreamableFile(Buffer.from(csv, 'utf8'), { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${fileName}"` });
  }
}

function toEntryRow(row: EntryListRow, splits: readonly SplitRow[]): EntryRow {
  const { accountId, accountName, counterId, counterName, ...rest } = row;
  return {
    ...rest,
    account: { id: accountId, name: accountName },
    counterAccount: counterId && counterName ? { id: counterId, name: counterName } : null,
    splits: splits.map(({ category, sphere, area, project }) => ({ category, sphere, area, project })),
  };
}
