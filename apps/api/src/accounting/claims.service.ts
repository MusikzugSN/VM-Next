import { Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  claimAmountCents,
  createClaimMetaSchema,
  downloadFileName,
  formatEuro,
  sanitizeFileName,
  type ApproveClaimBody,
  type ClaimDetailsResponse,
  type ClaimItemBody,
  type ClaimOptionsResponse,
  type ClaimRow,
  type ClaimsQuery,
  type ClaimsResponse,
  type CreateClaimMeta,
  type MyClaimsQuery,
  type MyClaimsResponse,
  type Ref,
  type ValidationError,
} from '@vm-web/shared';
import { rm } from 'node:fs/promises';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { uploadTempPath } from '../common/files/upload-temp';
import { uuidv7 } from '../common/ids/uuid-v7';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { ProblemException } from '../common/problem-details/problem.exception';
import { toJsonPointer } from '../common/validation/zod-validation.pipe';
import { startOfDayIn, todayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { DocumentService } from '../members-core/documents/document.service';
import { germanDate } from '../members-core/documents/text-layout';
import { AccountingAccessService } from './accounting-access.service';
import { accountScope, hasAccounting, inScope } from './accounting-scope';
import { ACCOUNTING_TEXTS } from './accounting-texts';
import { AccountsRepository } from './accounts.repository';
import { ClaimMailsService } from './claim-mails.service';
import { ClaimsRepository, type ClaimDetailRow, type ClaimItemRow, type ClaimListRow, type EntryClaim } from './claims.repository';
import { DonationCertificatesRepository } from './donation-certificates.repository';
import { MasterDataRepository } from './master-data.repository';
import { ReceiptsService, type NewReceipt, type UploadedReceipt } from './receipts.service';

const T = ACCOUNTING_TEXTS.claim;

@Injectable()
export class ClaimsService {
  constructor(
    @Inject(ClaimsRepository) private readonly repo: ClaimsRepository,
    @Inject(DonationCertificatesRepository) private readonly certificates: DonationCertificatesRepository,
    @Inject(AccountsRepository) private readonly accounts: AccountsRepository,
    @Inject(MasterDataRepository) private readonly master: MasterDataRepository,
    @Inject(ReceiptsService) private readonly receipts: ReceiptsService,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
    @Inject(ClaimMailsService) private readonly mails: ClaimMailsService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async ensembles(access: AccessContext): Promise<Ref[]> {
    const own = new Set(access.memberEnsembleIds());
    return (await this.accounts.activeEnsembles()).filter((ensemble) => ensemble.isRoot || own.has(ensemble.id)).map(({ id, name }) => ({ id, name }));
  }

  async openCount(access: AccessContext): Promise<number> {
    return (await this.repo.counts(accountScope(access))).open;
  }

  ofEntry(entryId: string): Promise<EntryClaim | null> {
    return this.repo.ofEntry(entryId);
  }

  async options(access: AccessContext): Promise<ClaimOptionsResponse> {
    const [ensembles, tax, projects, profileIban, lastIban] = await Promise.all([this.ensembles(access), this.master.tax(), this.master.projects(), this.repo.profileIban(access.userId), this.repo.lastIban(access.userId)]);
    const allowed = new Set(ensembles.map((ensemble) => ensemble.id));
    return {
      today: this.accounting.today(),
      mileageRateCents: tax.mileageRateCents,
      ensembles,
      projects: projects.filter((project) => !project.finished && (!project.ensemble || allowed.has(project.ensemble.id))).map(({ id, name, ensemble }) => ({ id, name, ensemble })),
      profileIban,
      lastIban,
    };
  }

  async mine(access: AccessContext, query: MyClaimsQuery): Promise<MyClaimsResponse> {
    return toPage(await this.repo.listOf(access.userId, query.limit + 1, lastIdOf(query.cursor)), query.limit, (row) => [row.id], toRow);
  }

  async list(access: AccessContext, query: ClaimsQuery): Promise<ClaimsResponse> {
    if (!hasAccounting(access)) throw ProblemException.forbidden();
    const scope = accountScope(access);
    const [rows, counts] = await Promise.all([this.repo.list(scope, query.view, query.limit + 1, lastIdOf(query.cursor)), this.repo.counts(scope)]);
    return { ...toPage(rows, query.limit, (row) => [row.id], toRow), counts };
  }

  async details(access: AccessContext, claimId: string): Promise<ClaimDetailsResponse> {
    const { claim, items } = await this.visible(access, claimId);
    const certificates = await this.certificates.ofClaim(claimId);
    const isOwn = claim.submittedById === access.userId;
    const books = access.has('accounting.book', claim.ensembleId);
    return {
      ...toRow(claim),
      items: items.map(toItem),
      iban: isOwn || books ? claim.iban : null,
      ibanMissing: (isOwn || books) && !claim.waived && !claim.iban && (claim.status === 'submitted' || claim.status === 'approved'),
      rejectReason: claim.rejectReason,
      decidedBy: claim.decidedBy,
      decidedAt: claim.decidedAt?.toISOString() ?? null,
      entryId: inScope(accountScope(access), claim.ensembleId) ? claim.entryId : null,
      isOwn,
      canDecide: books && !isOwn && claim.status === 'submitted',
      canWithdrawDecision: books && claim.status === 'approved',
      canDelete: isOwn && !certificates.length && (claim.status === 'submitted' || claim.status === 'rejected'),
      canCertify: books && !isOwn && claim.status === 'donated',
      certificates,
    };
  }

  async create(access: AccessContext, user: AccessUser, files: readonly UploadedReceipt[], metaRaw: unknown): Promise<{ id: string }> {
    try {
      const meta = parseMeta(metaRaw);
      const rate = await this.checkClaim(access, meta, files.length);
      const uploads = this.described(meta, files.length ? await this.receipts.inspect(files) : []);
      const id = uuidv7();
      await this.receipts.storeWith(user, meta.ensembleId, uploads, (rows) => {
        const pending = rows.map((row) => row.id);
        const items = meta.items.map((item, position) => ({
          id: uuidv7(),
          claimId: id,
          position,
          text: item.text,
          spentOn: item.spentOn,
          amountCents: claimAmountCents(item, rate),
          ...proofOf(item, rate, pending),
        }));
        const amountCents = items.reduce((sum, item) => sum + item.amountCents, 0);
        const { title, ensembleId, projectId, waived } = meta;
        return this.repo.insert({ id, title, ensembleId, projectId, waived, iban: waived ? null : meta.iban, amountCents, submittedBy: user.id, submittedByName: user.name }, items, rows);
      });
      this.mails.submitted(id);
      return { id };
    } finally {
      await Promise.all(files.map((file) => rm(uploadTempPath(file.path), { force: true })));
    }
  }

  async remove(access: AccessContext, claimId: string): Promise<void> {
    await this.receipts.discard(await this.repo.remove(claimId, access.userId));
  }

  async approve(access: AccessContext, user: AccessUser, claimId: string, body: ApproveClaimBody): Promise<{ id: string }> {
    const { claim, items } = await this.foreign(access, claimId);
    if (claim.status !== 'submitted') throw ProblemException.conflict('claim-decided');
    const statement: NewReceipt = {
      kind: 'own',
      fileName: downloadFileName(sanitizeFileName(T.file(claim.submittedBy)), 'pdf'),
      bytes: await this.statement(claim, items, user.name),
      mime: 'application/pdf',
      extension: 'pdf',
      issuer: claim.submittedBy.slice(0, 150),
      issuedOn: this.dayOf(claim.submittedAt),
      amountCents: claim.amountCents,
    };
    const id = await this.receipts.storeWith(user, claim.ensembleId, [statement], ([row]) => this.repo.approve(claimId, body, row, this.accounting.booking(access, user)));
    this.mails.decided(claimId, 'approved');
    return { id };
  }

  async reject(access: AccessContext, user: AccessUser, claimId: string, reason: string): Promise<void> {
    await this.foreign(access, claimId);
    await this.repo.reject(claimId, reason, this.accounting.booking(access, user));
    this.mails.decided(claimId, 'rejected');
  }

  async withdrawDecision(access: AccessContext, user: AccessUser, claimId: string): Promise<void> {
    await this.receipts.discard(await this.repo.withdrawDecision(claimId, this.accounting.booking(access, user)));
  }

  clearIbans(today: string): Promise<number> {
    return this.repo.clearIbans((days) => startOfDayIn(addDays(today, -days), this.config.get('APP_TIMEZONE')));
  }

  async visible(access: AccessContext, claimId: string) {
    const found = await this.repo.find(claimId);
    if (!found || (found.claim.submittedById !== access.userId && !inScope(accountScope(access), found.claim.ensembleId))) throw ProblemException.notFound();
    return found;
  }

  async foreign(access: AccessContext, claimId: string) {
    const found = await this.visible(access, claimId);
    if (found.claim.submittedById === access.userId) throw ProblemException.conflict('own-claim');
    return found;
  }

  private async checkClaim(access: AccessContext, meta: CreateClaimMeta, fileCount: number): Promise<number> {
    const { today, ensembles, projects, mileageRateCents } = await this.options(access);
    if (meta.items.filter((item) => item.kind === 'receipt').length !== fileCount) throw ProblemException.validation([{ path: '/body/meta/items', code: 'count_mismatch' }]);
    if (!ensembles.some((ensemble) => ensemble.id === meta.ensembleId)) throw ProblemException.notFound('Unknown ensemble');
    const project = meta.projectId && projects.find((candidate) => candidate.id === meta.projectId);
    if (meta.projectId && (!project || (project.ensemble && project.ensemble.id !== meta.ensembleId))) throw ProblemException.notFound('Unknown project');
    const late: ValidationError[] = meta.items.flatMap((item, index) => (item.spentOn > today ? [{ path: `/body/meta/items/${index}/spentOn`, code: 'date_in_future' }] : []));
    if (late.length) throw ProblemException.validation(late);
    if (!mileageRateCents && meta.items.some((item) => item.kind === 'travel')) throw ProblemException.validation([{ path: '/body/meta/items', code: 'invalid_value' }]);
    return mileageRateCents;
  }

  private described(meta: CreateClaimMeta, uploads: readonly NewReceipt[]): NewReceipt[] {
    const spent = meta.items.filter((item) => item.kind === 'receipt');
    return uploads.map((upload, index) => ({ ...upload, issuer: spent[index].text, issuedOn: spent[index].spentOn, amountCents: spent[index].amountCents }));
  }

  private statement(claim: ClaimDetailRow, items: readonly ClaimItemRow[], approvedBy: string): Promise<Uint8Array> {
    const today = this.accounting.today();
    const { rows } = T;
    return this.documents.pdf({
      title: T.title,
      createdOn: today,
      blocks: [
        {
          kind: 'table',
          columns: T.columns,
          widths: [1, 2],
          rows: [
            [rows.title, claim.title],
            [rows.ensemble, claim.ensembleName],
            ...(claim.project ? [[rows.project, claim.project]] : []),
            [rows.by, claim.submittedBy],
            [rows.submittedOn, germanDate(this.dayOf(claim.submittedAt))],
            [rows.approvedBy, approvedBy],
            [rows.approvedOn, germanDate(today)],
          ],
        },
        { kind: 'heading', text: T.items },
        {
          kind: 'table',
          columns: T.itemColumns,
          widths: [2, 4, 4, 2],
          rows: [
            ...items.map((item) => [germanDate(item.spentOn), item.text, proofText(item), formatEuro(item.amountCents)]),
            [T.total, '', '', formatEuro(claim.amountCents)],
          ],
        },
        ...(items.some((item) => item.missingReason) ? [{ kind: 'paragraph' as const, text: T.missingInfo }] : []),
        ...(claim.waived ? [{ kind: 'paragraph' as const, text: T.waived(claim.submittedBy) }] : []),
      ],
    });
  }

  dayOf(date: Date): string {
    return todayIn(this.config.get('APP_TIMEZONE'), date);
  }
}

function lastIdOf(cursor: string | undefined): string | undefined {
  const key = decodeCursor(cursor, 1);
  return key && String(key[0]);
}

function proofOf(item: ClaimItemBody, rateCents: number, receiptIds: string[]) {
  if (item.kind === 'travel') return { km: item.km, rateCents };
  return item.kind === 'missing' ? { missingReason: item.reason } : { receiptId: receiptIds.shift() };
}

function proofText(item: ClaimItemRow): string {
  if (item.missingReason) return T.missing(item.missingReason);
  return item.fileName ?? T.travel(item.km ?? 0, formatEuro(item.rateCents ?? 0));
}

function parseMeta(raw: unknown): CreateClaimMeta {
  let json: unknown;
  try {
    json = typeof raw === 'string' ? JSON.parse(raw) : undefined;
  } catch {
    json = undefined;
  }
  if (json === undefined) throw ProblemException.validation([{ path: '/body/meta', code: 'invalid_json' }]);
  const result = createClaimMetaSchema.safeParse(json);
  if (result.success) return result.data;
  throw ProblemException.validation(result.error.issues.map((issue) => ({ path: toJsonPointer(['body', 'meta', ...issue.path]), code: issue.code === 'custom' ? issue.message : issue.code })));
}

function toRow(row: ClaimListRow): ClaimRow {
  const { id, title, status, amountCents, waived, submittedBy, submittedAt, project } = row;
  return { id, title, status, amountCents, waived, submittedBy, submittedAt: submittedAt.toISOString(), project, ensemble: { id: row.ensembleId, name: row.ensembleName } };
}

function toItem(item: ClaimItemRow): ClaimDetailsResponse['items'][number] {
  const { id, text, spentOn, amountCents, km, rateCents, receiptId, fileName, mime, missingReason } = item;
  return {
    id,
    text,
    spentOn,
    amountCents,
    travel: km !== null && rateCents !== null ? { km, rateCents } : null,
    receipt: receiptId && fileName && mime ? { id: receiptId, fileName, mime } : null,
    missingReason,
  };
}
