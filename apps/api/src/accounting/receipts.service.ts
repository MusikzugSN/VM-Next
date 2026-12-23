import { Inject, Injectable, Logger, StreamableFile } from '@nestjs/common';
import { downloadFileName, formatEuro, sanitizeFileName, type DownloadExtension, type OwnReceiptBody, type Receipt, type ReceiptsQuery, type ReceiptsResponse, type UploadReceiptsResponse, type ValidationError } from '@vm-web/shared';
import { createHash } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { contentDisposition } from '../common/files/download-names';
import { uploadTempPath } from '../common/files/upload-temp';
import { uuidv7 } from '../common/ids/uuid-v7';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DocumentService } from '../members-core/documents/document.service';
import { germanDate } from '../members-core/documents/text-layout';
import { FILE_STORAGE, type IFileStorage } from '../storage/file-storage';
import { readOrNotFound } from '../storage/read-or-not-found';
import { InvalidPdfError, inspectPdf } from '../uploads/pdf-tools';
import { AccountingAccessService } from './accounting-access.service';
import { ACCOUNTING_TEXTS as T } from './accounting-texts';
import { readInvoice, receiptMime } from './e-invoice';
import { ReceiptsRepository, type LinkedEntry, type ReceiptInsert, type ReceiptListRow, type ReceiptScope } from './receipts.repository';

export interface UploadedReceipt {
  originalname: string;
  path: string;
}

export interface NewReceipt {
  fileName: string;
  bytes: Uint8Array;
  mime: string;
  extension: DownloadExtension;
  kind: 'upload' | 'own';
  format?: 'zugferd' | 'xrechnung';
  issuer?: string | null;
  issuedOn?: string | null;
  amountCents?: number | null;
}

@Injectable()
export class ReceiptsService {
  private readonly logger = new Logger('AccountingReceipts');

  constructor(
    @Inject(ReceiptsRepository) private readonly repo: ReceiptsRepository,
    @Inject(AccountingAccessService) private readonly accounting: AccountingAccessService,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(FILE_STORAGE) private readonly storage: IFileStorage,
  ) {}

  async list(access: AccessContext, query: ReceiptsQuery): Promise<ReceiptsResponse> {
    const scope = await this.accounting.receiptScope(access);
    const [rows, openCount] = await Promise.all([this.repo.list(scope, query, decodeCursor(query.cursor, 1)), this.repo.openCount(scope)]);
    const entries = await this.entriesOf(scope, rows);
    return { ...toPage(rows, query.limit, (row) => [row.id], (row) => toReceipt(access, row, entries.get(row.id) ?? [])), openCount };
  }

  async byIds(access: AccessContext, ids: readonly string[]): Promise<Receipt[]> {
    const scope = await this.accounting.receiptScope(access);
    const rows = await this.repo.byIds(scope, ids);
    const entries = await this.entriesOf(scope, rows);
    return rows.map((row) => toReceipt(access, row, entries.get(row.id) ?? []));
  }

  async assertVisible(access: AccessContext, receiptId: string): Promise<void> {
    if (!(await this.byIds(access, [receiptId])).length) throw ProblemException.notFound('Unknown receipt');
  }

  async upload(user: AccessUser, ensembleId: string, files: readonly UploadedReceipt[]): Promise<UploadReceiptsResponse> {
    try {
      if (!files.length) throw ProblemException.validation([{ path: '/files', code: 'too_small' }]);
      return { ids: await this.store(user, ensembleId, await this.inspect(files)) };
    } finally {
      await Promise.all(files.map(async (file) => rm(uploadTempPath(file.path), { force: true })));
    }
  }

  async createOwn(access: AccessContext, user: AccessUser, body: OwnReceiptBody): Promise<UploadReceiptsResponse> {
    if (body.issuedOn > this.accounting.today()) throw ProblemException.validation([{ path: '/body/issuedOn', code: 'date_in_future' }]);
    const names = T.own.rows;
    const amountCents = Math.abs(body.amountCents);
    const pdf = await this.documents.pdf({
      title: T.own.title,
      createdOn: this.accounting.today(),
      blocks: [
        {
          kind: 'table',
          columns: T.own.columns,
          widths: [1, 2],
          rows: [
            [names.issuedOn, germanDate(body.issuedOn)],
            [names.amount, formatEuro(amountCents)],
            [names.recipient, body.recipient],
            [names.purpose, body.purpose],
            [names.reason, body.reason],
            [names.ensemble, access.ensembleName(body.ensembleId) ?? ''],
            [names.by, user.name],
          ],
        },
      ],
    });
    const fileName = downloadFileName(sanitizeFileName(T.own.file(body.recipient)), 'pdf');
    return { ids: await this.store(user, body.ensembleId, [{ kind: 'own', fileName, bytes: pdf, mime: 'application/pdf', extension: 'pdf', issuer: body.recipient, issuedOn: body.issuedOn, amountCents }]) };
  }

  async file(access: AccessContext, receiptId: string, download: boolean): Promise<StreamableFile> {
    const file = await this.repo.file(await this.accounting.fileScope(access), receiptId);
    if (!file) throw ProblemException.notFound();
    const body = await readOrNotFound(this.storage, file.fileKey, this.logger, `Receipt ${receiptId} missing in storage`);
    const inline = !download && file.mime !== 'application/xml';
    return new StreamableFile(body, { type: file.mime, disposition: contentDisposition(inline ? 'inline' : 'attachment', file.fileName) });
  }

  async remove(access: AccessContext, receiptId: string): Promise<void> {
    const [receipt] = await this.byIds(access, [receiptId]);
    if (!receipt) throw ProblemException.notFound();
    if (!mayDelete(access, receipt.ensemble.id)) throw ProblemException.forbidden();
    await this.storage.delete(await this.repo.removeUnused(receiptId));
  }

  private entriesOf(scope: ReceiptScope, rows: readonly ReceiptListRow[]): Promise<Map<string, LinkedEntry[]>> {
    return this.repo.entriesOf(rows.map((row) => row.id), scope.accounts);
  }

  async inspect(files: readonly UploadedReceipt[]): Promise<NewReceipt[]> {
    const errors: ValidationError[] = [];
    const result: NewReceipt[] = [];
    for (const [index, file] of files.entries()) {
      const bytes = await readFile(uploadTempPath(file.path));
      const type = receiptMime(bytes);
      const problem = type ? await pdfProblem(type.mime, bytes) : 'unsupported';
      if (!type || problem) {
        errors.push({ path: `/files/${index}`, code: problem ?? 'unsupported' });
        continue;
      }
      const invoice = await readInvoice(bytes, type.mime);
      result.push({ kind: 'upload', fileName: receiptName(file.originalname, type.extension), bytes, ...type, format: invoice?.format, ...invoice?.data });
    }
    if (errors.length) throw new ProblemException(415, 'unsupported-media-type', 'Only PDF, JPEG, PNG and e-invoices', errors);
    return result;
  }

  private store(user: AccessUser, ensembleId: string, receipts: readonly NewReceipt[]): Promise<string[]> {
    return this.storeWith(user, ensembleId, receipts, async (rows) => {
      await this.repo.insert(rows);
      return rows.map((row) => row.id);
    });
  }

  async discard(fileKeys: readonly string[]): Promise<void> {
    await Promise.all(fileKeys.map((key) => this.storage.delete(key)));
  }

  async storeWith<T>(user: AccessUser, ensembleId: string, receipts: readonly NewReceipt[], insert: (rows: ReceiptInsert[]) => Promise<T>): Promise<T> {
    const written: string[] = [];
    try {
      const rows: ReceiptInsert[] = [];
      for (const { bytes, extension, ...receipt } of receipts) {
        const id = uuidv7();
        const fileKey = `receipts/${id}.${extension}`;
        await this.storage.write(fileKey, Buffer.from(bytes));
        written.push(fileKey);
        rows.push({ ...receipt, id, fileKey, ensembleId, sizeBytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), uploadedBy: user.id, uploadedByName: user.name });
      }
      return await insert(rows);
    } catch (error) {
      await Promise.all(written.map((key) => this.storage.delete(key).catch(() => undefined)));
      throw error;
    }
  }
}

const mayDelete = (access: AccessContext, ensembleId: string): boolean => access.has('accounting.receipts', ensembleId);

async function pdfProblem(mime: string, bytes: Uint8Array): Promise<string | null> {
  if (mime !== 'application/pdf') return null;
  try {
    await inspectPdf(bytes);
    return null;
  } catch (error) {
    if (error instanceof InvalidPdfError) return error.problem;
    throw error;
  }
}

function receiptName(originalName: string, extension: DownloadExtension): string {
  const decoded = Buffer.from(originalName, 'latin1');
  const name = decoded.toString('latin1') === originalName ? decoded.toString('utf8') : originalName;
  const readable = name.includes('\uFFFD') ? originalName : name;
  return downloadFileName(sanitizeFileName(readable.replace(/\.[^.]*$/, '')), extension);
}

function toReceipt(access: AccessContext, row: ReceiptListRow, entries: readonly LinkedEntry[]): Receipt {
  return {
    id: row.id,
    kind: row.kind,
    fileName: row.fileName,
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    format: row.format,
    ensemble: { id: row.ensembleId, name: row.ensembleName },
    uploadedBy: row.uploadedByName,
    uploadedAt: row.createdAt.toISOString(),
    issuer: row.issuer,
    issuedOn: row.issuedOn,
    amountCents: row.amountCents,
    entries: entries.map(({ id, number, bookedOn, text }) => ({ id, number, bookedOn, text })),
    claimId: row.claimId,
    canBook: !row.claimId && access.ensemblesWith('accounting.book').length > 0,
    canDelete: !row.used && mayDelete(access, row.ensembleId),
  };
}
