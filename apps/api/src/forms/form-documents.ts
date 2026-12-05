import type { PDFDocument, PDFImage } from 'pdf-lib';
import { germanDate } from '../members-core/documents/text-layout';
import { createFormDocument, FILL, FormPage, MUTED, type PdfFonts } from './form-pdf';
import { FORM_TEXTS } from './form-texts';
import { markdownBlocks } from './markdown-blocks';

export interface Branding {
  clubName: string;
  logo: PDFImage | null;
  address: string | null;
}

export interface ConsentFormInput {
  member: { name: string; memberNumber: string };
  code: string;
  url: string;
  shortAddress: string;
  issuedOn: string;
  validUntil: string;
  validDays: number;
  textsFrom: string | null;
  types: readonly { name: string; text: string }[];
}

export interface ApplicationInput {
  onlineUrl: string | null;
  statuteFrom: string | null;
  models: readonly { name: string; annualFeeCents: number | null; feeIsMinimum: boolean }[];
  consents: readonly { name: string; text: string }[];
  today: string;
}

const t = FORM_TEXTS;

function euro(cents: number): string {
  return (cents / 100).toLocaleString('de-DE', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
}

export function drawConsentForm(doc: PDFDocument, fonts: PdfFonts, branding: Branding, input: ConsentFormInput, today: string): void {
  const c = t.consent;
  let p = new FormPage(doc, fonts);
  const qrSize = 78;
  const codeWidth = 120;
  p.clubHeader(branding.clubName, branding.logo, branding.address, p.width - qrSize - codeWidth - 16);
  const qrX = p.left + p.width - qrSize;
  p.qr(input.url, qrX, p.y + 6, qrSize);
  const codeX = qrX - codeWidth - 8;
  p.text(c.code, { x: codeX, y: p.y, size: 8, color: MUTED, width: codeWidth, align: 'right' });
  p.text(input.code, { x: codeX, y: p.y - 12, size: 12, font: fonts.mono, width: codeWidth, align: 'right' });
  p.text(c.validUntil(germanDate(input.validUntil)), { x: codeX, y: p.y - 28, size: 8, color: MUTED, width: codeWidth, align: 'right' });
  p.gap(qrSize + 4);
  p.rule(1.5);
  p.gap(10);
  p.text(c.title, { size: 20, font: fonts.bold });
  p.text(c.subtitle, { size: 10, color: MUTED });
  p.gap(8);

  const infoHeight = 36;
  p.page.drawRectangle({ x: p.left, y: p.y - infoHeight, width: p.width, height: infoHeight, color: FILL });
  const third = p.width / 3;
  const info: [string, string][] = [
    [c.member, input.member.name],
    [c.memberNumber, input.member.memberNumber],
    [c.issued, c.issuedValue(germanDate(input.issuedOn), input.validDays)],
  ];
  info.forEach(([label, value], i) => {
    p.text(label, { x: p.left + 10 + i * third, y: p.y - 6, size: 8, color: MUTED, width: third - 16 });
    p.text(value, { x: p.left + 10 + i * third, y: p.y - 17, size: 10, font: fonts.bold, width: third - 16 });
  });
  p.gap(infoHeight + 10);
  p.text(c.intro, { size: 9.5 });
  p.gap(8);

  const boxColumn = 40;
  const textWidth = p.width - boxColumn * 2 - 8;
  const header = () => {
    p.text(c.columns.consent, { size: 8.5, font: fonts.bold, width: textWidth });
    p.text(c.columns.yes, { x: p.left + textWidth + 8, y: p.y + 8.5 * 1.35, size: 8.5, font: fonts.bold, width: boxColumn, align: 'right' });
    p.text(c.columns.no, { x: p.left + textWidth + 8 + boxColumn, y: p.y + 8.5 * 1.35, size: 8.5, font: fonts.bold, width: boxColumn, align: 'right' });
    p.gap(2);
    p.rule(1.2);
    p.gap(6);
  };
  header();
  for (const type of input.types) {
    const height = p.textHeight(type.name, 9.5, textWidth, fonts.bold) + p.textHeight(type.text, 9, textWidth) + 10;
    if (!p.room(height + 140)) {
      p.footer(c.versions(input.textsFrom ? germanDate(input.textsFrom) : '–'), c.created(germanDate(today)));
      p = new FormPage(doc, fonts);
      header();
    }
    const top = p.y;
    p.text(type.name, { size: 9.5, font: fonts.bold, width: textWidth });
    p.text(type.text, { size: 9, width: textWidth });
    p.box(p.left + textWidth + 8 + boxColumn - 14, top - 1, 13);
    p.box(p.left + textWidth + 8 + boxColumn * 2 - 14, top - 1, 13);
    p.gap(4);
    p.rule(0.5, MUTED);
    p.gap(6);
  }

  p.gap(4);
  const hint = `${c.onlineTitle} ${c.online(input.shortAddress)}`;
  const hintHeight = p.textHeight(hint, 9, p.width - 20) + 14;
  p.page.drawRectangle({ x: p.left, y: p.y - hintHeight, width: p.width, height: hintHeight, borderColor: MUTED, borderWidth: 1, borderDashArray: [3, 3] });
  p.text(hint, { x: p.left + 10, y: p.y - 7, size: 9, width: p.width - 20 });
  p.gap(hintHeight + 18);

  p.fieldRow([c.placeDate, c.signature], [1, 1.4], 26);
  p.fieldRow([c.guardianName, c.guardianSignature], [1, 1.4], 26);
  p.footer(c.versions(input.textsFrom ? germanDate(input.textsFrom) : '–'), c.created(germanDate(today)));
}

export function drawNotice(doc: PDFDocument, fonts: PdfFonts, branding: Branding, markdown: string): void {
  let p = new FormPage(doc, fonts);
  const start = () => {
    p.text(branding.clubName, { size: 11, font: fonts.bold });
    p.gap(4);
    p.rule(1.5);
    p.gap(10);
  };
  start();
  p.text(t.notice.title, { size: 20, font: fonts.bold });
  p.text(t.notice.subtitle, { size: 10, color: MUTED });
  p.gap(8);
  for (const block of markdownBlocks(markdown)) {
    if (block.kind === 'title') continue;
    const size = block.kind === 'heading' ? 11 : 9;
    const font = block.kind === 'heading' ? fonts.bold : fonts.regular;
    const indent = block.kind === 'bullet' ? 10 : 0;
    const text = block.kind === 'bullet' ? `• ${block.text}` : block.text;
    const height = p.textHeight(text, size, p.width - indent, font) + (block.kind === 'heading' ? 24 : 4);
    if (!p.room(height)) {
      p = new FormPage(doc, fonts);
      start();
    }
    if (block.kind === 'heading') p.gap(6);
    p.text(text, { x: p.left + indent, size, font, width: p.width - indent });
    p.gap(block.kind === 'bullet' ? 1 : 5);
  }
}

export function drawApplication(doc: PDFDocument, fonts: PdfFonts, branding: Branding, input: ApplicationInput): void {
  const a = t.application;
  const p = new FormPage(doc, fonts);
  const qrSize = 64;
  p.clubHeader(branding.clubName, branding.logo, branding.address, input.onlineUrl ? p.width - qrSize - 130 : p.width);
  if (input.onlineUrl) {
    const qrX = p.left + p.width - qrSize;
    p.qr(input.onlineUrl, qrX, p.y + 4, qrSize);
    p.text(a.online, { x: qrX - 128, y: p.y - 8, size: 8, color: MUTED, width: 120, align: 'right' });
    p.text(input.onlineUrl.replace(/^https?:\/\//, ''), { x: qrX - 128, y: p.y - 20, size: 8, font: fonts.bold, width: 120, align: 'right' });
  }
  p.gap(input.onlineUrl ? qrSize + 4 : 40);
  p.text(a.title, { size: 20, font: fonts.bold });
  p.gap(8);
  const section = (title: string) => {
    p.text(title, { size: 10, font: fonts.bold });
    p.gap(1);
    p.rule(1);
    p.gap(4);
  };
  const f = a.fields;
  section(a.aboutYou);
  p.fieldRow([f.firstName, f.lastName, f.birthDate], [1, 1, 0.7]);
  p.fieldRow([f.street, f.postalCode, f.city], [2, 0.6, 1]);
  p.fieldRow([f.email, f.phone, f.mobile], [1.3, 1, 1]);
  p.fieldRow([f.gender], [1]);

  if (input.models.length) {
    section(a.membership);
    const half = p.width / 2;
    input.models.forEach((model, i) => {
      const x = p.left + (i % 2) * half;
      const fee = model.annualFeeCents === null ? '' : ` · ${a.fee(euro(model.annualFeeCents), model.feeIsMinimum)}`;
      p.box(x, p.y, 10);
      p.text(`${model.name}${fee}`, { x: x + 16, y: p.y, size: 9.5, width: half - 20 });
      if (i % 2 === 1 || i === input.models.length - 1) p.gap(16);
    });
    p.gap(6);
  }

  section(a.guardian);
  p.fieldRow([a.guardianFields.name, a.guardianFields.phone], [1.3, 1]);
  p.fieldRow([a.guardianFields.address], [1]);

  if (input.consents.length) {
    section(a.consents);
    for (const consent of input.consents) {
      const body = `${consent.name}: ${consent.text}`;
      const height = p.textHeight(body, 8.5, p.width - 18);
      p.box(p.left, p.y, 10);
      p.text(body, { x: p.left + 16, y: p.y, size: 8.5, width: p.width - 18 });
      p.gap(height + 5);
    }
  }
  p.gap(4);
  p.box(p.left, p.y, 10);
  p.text(a.accept, { x: p.left + 16, size: 9.5, width: p.width - 18 });
  p.gap(10);
  p.fieldRow([a.signatures.placeDate, a.signatures.applicant, a.signatures.guardian], [1, 1.4, 1.4], 26);

  const officeHeight = 54;
  p.page.drawRectangle({ x: p.left, y: p.y - officeHeight, width: p.width, height: officeHeight, color: FILL });
  p.text(a.office, { x: p.left + 10, y: p.y - 8, size: 8.5, font: fonts.bold, width: p.width - 20 });
  const quarter = (p.width - 20) / 4;
  a.officeFields.forEach((label, i) => {
    const x = p.left + 10 + i * quarter;
    p.page.drawLine({ start: { x, y: p.y - 38 }, end: { x: x + quarter - 12, y: p.y - 38 }, thickness: 0.8 });
    p.text(label, { x, y: p.y - 41, size: 7.5, color: MUTED, width: quarter - 12 });
  });
  p.gap(officeHeight + 8);
  p.footer(input.statuteFrom ? a.statute(germanDate(input.statuteFrom)) : '', a.created(germanDate(input.today)));
}

export { createFormDocument };
