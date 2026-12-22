import { CONTACT_MAX, isoDateSchema, type DownloadExtension, type ReceiptFormat } from '@vm-web/shared';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { inflateSync } from 'node:zlib';

const XML_MAX_BYTES = 10 * 1024 * 1024;

export interface InvoiceData {
  issuer: string | null;
  issuedOn: string | null;
  amountCents: number | null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decodeEntities = (text: string): string =>
  text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (whole, name: string) => {
    if (!name.startsWith('#')) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

function element(xml: string, name: string): { attributes: string; content: string } | null {
  const open = new RegExp(`<(?:[\\w.-]+:)?${name}(\\s[^>]*)?>`).exec(xml);
  if (!open || open[0].endsWith('/>')) return null;
  const start = open.index + open[0].length;
  const close = new RegExp(`</(?:[\\w.-]+:)?${name}\\s*>`).exec(xml.slice(start));
  return close && { attributes: open[1] ?? '', content: xml.slice(start, start + close.index) };
}

function find(xml: string, ...path: string[]): string | null {
  let content: string | null = xml;
  for (const name of path) content = content && (element(content, name)?.content ?? null);
  return content && !content.includes('<') ? decodeEntities(content).trim() || null : null;
}

function toCents(value: string | null): number | null {
  if (!value || !/^-?\d{1,9}(\.\d+)?$/.test(value)) return null;
  return Math.round(Number(value) * 100);
}

function toDate(value: string | null): string | null {
  const compact = value && /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  const parsed = isoDateSchema.safeParse(compact ? compact.slice(1).join('-') : value?.slice(0, 10));
  return parsed.success ? parsed.data : null;
}

const signed = (cents: number | null, credit: boolean): number | null => (cents === null ? null : credit && cents ? -cents : cents);

export function parseInvoiceXml(source: string): InvoiceData | null {
  const xml = source.replace(/<!--[\s\S]*?-->/g, '');
  const root = /<(?:[\w.-]+:)?(CrossIndustryInvoice|Invoice|CreditNote)[\s>]/.exec(xml)?.[1];
  if (!root) return null;
  if (root === 'CrossIndustryInvoice') {
    const credit = find(xml, 'ExchangedDocument', 'TypeCode') === '381';
    return {
      issuer: find(xml, 'SellerTradeParty', 'Name')?.slice(0, CONTACT_MAX) ?? null,
      issuedOn: toDate(find(xml, 'ExchangedDocument', 'IssueDateTime', 'DateTimeString')),
      amountCents: signed(toCents(find(xml, 'SpecifiedTradeSettlementHeaderMonetarySummation', 'GrandTotalAmount')), credit),
    };
  }
  if (!xml.includes('urn:oasis:names:specification:ubl:schema:xsd')) return null;
  const seller = element(xml, 'AccountingSupplierParty')?.content ?? '';
  return {
    issuer: (find(seller, 'PartyLegalEntity', 'RegistrationName') ?? find(seller, 'PartyName', 'Name'))?.slice(0, CONTACT_MAX) ?? null,
    issuedOn: toDate(find(xml, 'IssueDate')),
    amountCents: signed(toCents(find(xml, 'LegalMonetaryTotal', 'TaxInclusiveAmount')), root === 'CreditNote'),
  };
}

export function decodeXml(bytes: Uint8Array): string | null {
  if (bytes.length > XML_MAX_BYTES) return null;
  const buffer = Buffer.from(bytes);
  const text = buffer[0] === 0xff && buffer[1] === 0xfe ? buffer.toString('utf16le') : buffer.toString('utf8');
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  return trimmed.startsWith('<') ? trimmed : null;
}

function streamBytes(stream: PDFRawStream): Uint8Array | null {
  const filter = stream.dict.lookup(PDFName.of('Filter'));
  const names = filter instanceof PDFArray ? filter.asArray().map(String) : filter ? [String(filter)] : [];
  if (!names.length) return stream.contents;
  if (names.length !== 1 || names[0] !== '/FlateDecode') return null;
  try {
    return inflateSync(stream.contents, { maxOutputLength: XML_MAX_BYTES });
  } catch {
    return null;
  }
}

async function attachedInvoice(pdf: Uint8Array): Promise<InvoiceData | null> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const files = object.lookup(PDFName.of('EF'));
    if (!(files instanceof PDFDict)) continue;
    const stream = files.lookup(PDFName.of('F')) ?? files.lookup(PDFName.of('UF'));
    if (!(stream instanceof PDFRawStream)) continue;
    const bytes = streamBytes(stream);
    const xml = bytes && decodeXml(bytes);
    const invoice = xml && parseInvoiceXml(xml);
    if (invoice) return invoice;
  }
  return null;
}

export async function readInvoice(bytes: Uint8Array, mime: string): Promise<{ format: ReceiptFormat; data: InvoiceData } | null> {
  if (mime === 'application/pdf') {
    const data = await attachedInvoice(bytes).catch(() => null);
    return data && { format: 'zugferd', data };
  }
  if (mime !== 'application/xml') return null;
  const xml = decodeXml(bytes);
  const data = xml && parseInvoiceXml(xml);
  return data ? { format: 'xrechnung', data } : null;
}

export function receiptMime(bytes: Uint8Array): { mime: string; extension: DownloadExtension } | null {
  const head = Buffer.from(bytes.subarray(0, 1024));
  if (head.includes('%PDF-')) return { mime: 'application/pdf', extension: 'pdf' };
  if (head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { mime: 'image/jpeg', extension: 'jpg' };
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', extension: 'png' };
  const xml = decodeXml(bytes);
  return xml && parseInvoiceXml(xml) ? { mime: 'application/xml', extension: 'xml' } : null;
}
