import { Inject, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { ClubSettingsRepository } from '../../settings/club-settings.repository';
import { FILE_STORAGE, type IFileStorage } from '../../storage/file-storage';
import { streamToBuffer } from '../../storage/stream-utils';
import { DOCUMENT_TEXTS } from './document-texts';
import { excelSheetName, germanDate, replaceUnsupported, wrapText } from './text-layout';

export type DocumentBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'table'; columns: readonly string[]; rows: readonly (readonly string[])[]; widths?: readonly number[] };

export interface PdfInput {
  title: string;
  subtitle?: string | null;
  createdOn: string;
  blocks: readonly DocumentBlock[];
}

export interface XlsxSheet {
  name: string;
  columns: readonly { header: string; width?: number }[];
  rows: readonly (readonly (string | number | null)[])[];
}

const PAGE = { width: 595.28, height: 841.89, margin: 56 };
const INK = rgb(0.09, 0.09, 0.11);
const MUTED = rgb(0.39, 0.39, 0.42);
const RULE = rgb(0.89, 0.89, 0.91);
const HEADER_FILL = rgb(0.96, 0.96, 0.96);

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

class PdfWriter {
  private page!: PDFPage;
  private y = 0;
  readonly pages: PDFPage[] = [];

  constructor(
    private readonly doc: PDFDocument,
    readonly fonts: Fonts,
    private readonly clubName: string,
    private readonly logo: PDFImage | null,
  ) {}

  get contentWidth(): number {
    return PAGE.width - 2 * PAGE.margin;
  }

  text(value: string, font: PDFFont = this.fonts.regular): string {
    return replaceUnsupported(value, (char) => {
      try {
        font.encodeText(char);
        return true;
      } catch {
        return false;
      }
    });
  }

  lines(value: string, size: number, width: number, font: PDFFont = this.fonts.regular): string[] {
    return wrapText(this.text(value, font), width, (s) => font.widthOfTextAtSize(s, size));
  }

  newPage(): void {
    this.page = this.doc.addPage([PAGE.width, PAGE.height]);
    this.pages.push(this.page);
    let top = PAGE.height - PAGE.margin;
    let textX = PAGE.margin;
    if (this.logo) {
      const scaled = this.logo.scaleToFit(28, 28);
      this.page.drawImage(this.logo, { x: PAGE.margin, y: top - scaled.height, width: scaled.width, height: scaled.height });
      textX += scaled.width + 8;
    }
    this.page.drawText(this.text(this.clubName, this.fonts.bold), { x: textX, y: top - 18, size: 10, font: this.fonts.bold, color: INK });
    top -= 40;
    this.page.drawLine({ start: { x: PAGE.margin, y: top }, end: { x: PAGE.width - PAGE.margin, y: top }, thickness: 0.5, color: RULE });
    this.y = top - 20;
  }

  ensure(height: number): boolean {
    if (this.y - height >= PAGE.margin + 24) return false;
    this.newPage();
    return true;
  }

  write(lines: readonly string[], options: { size: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number; x?: number }): void {
    const lineHeight = options.size * 1.35;
    for (const line of lines) {
      this.ensure(lineHeight);
      this.page.drawText(line, { x: options.x ?? PAGE.margin, y: this.y - options.size, size: options.size, font: options.font ?? this.fonts.regular, color: options.color ?? INK });
      this.y -= lineHeight;
    }
    this.y -= options.gap ?? 0;
  }

  table(block: Extract<DocumentBlock, { kind: 'table' }>): void {
    const size = 9;
    const lineHeight = 12;
    const padding = 4;
    const ratios = block.widths ?? block.columns.map(() => 1);
    const sum = ratios.reduce((a, b) => a + b, 0);
    const widths = ratios.map((r) => (r / sum) * this.contentWidth);
    const cells = (values: readonly string[], font: PDFFont) => values.map((v, i) => this.lines(v, size, widths[i] - 2 * padding, font));
    const header = cells(block.columns, this.fonts.bold);

    const drawRow = (rowLines: string[][], font: PDFFont, fill: boolean) => {
      const height = Math.max(1, ...rowLines.map((l) => l.length)) * lineHeight + 2 * padding;
      if (fill) this.page.drawRectangle({ x: PAGE.margin, y: this.y - height, width: this.contentWidth, height, color: HEADER_FILL });
      let x = PAGE.margin;
      rowLines.forEach((lines, i) => {
        lines.forEach((line, n) => this.page.drawText(line, { x: x + padding, y: this.y - padding - size - n * lineHeight, size, font, color: INK }));
        x += widths[i];
      });
      this.y -= height;
      this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: PAGE.width - PAGE.margin, y: this.y }, thickness: 0.5, color: RULE });
    };
    const rowHeight = (rowLines: string[][]) => Math.max(1, ...rowLines.map((l) => l.length)) * lineHeight + 2 * padding;

    this.ensure(rowHeight(header) * 2);
    drawRow(header, this.fonts.bold, true);
    for (const row of block.rows) {
      const rowLines = cells(row, this.fonts.regular);
      if (this.ensure(rowHeight(rowLines))) drawRow(header, this.fonts.bold, true);
      drawRow(rowLines, this.fonts.regular, false);
    }
    this.y -= 12;
  }

  footer(createdOn: string): void {
    const size = 8;
    const left = this.text(`${this.clubName} · ${DOCUMENT_TEXTS.asOf(germanDate(createdOn))}`);
    this.pages.forEach((page, index) => {
      const right = DOCUMENT_TEXTS.page(index + 1, this.pages.length);
      page.drawText(left, { x: PAGE.margin, y: PAGE.margin - 12, size, font: this.fonts.regular, color: MUTED });
      page.drawText(right, { x: PAGE.width - PAGE.margin - this.fonts.regular.widthOfTextAtSize(right, size), y: PAGE.margin - 12, size, font: this.fonts.regular, color: MUTED });
    });
  }
}

@Injectable()
export class DocumentService {
  constructor(
    @Inject(ClubSettingsRepository) private readonly settings: ClubSettingsRepository,
    @Inject(FILE_STORAGE) private readonly storage: IFileStorage,
  ) {}

  async pdf(input: PdfInput): Promise<Uint8Array> {
    const club = await this.settings.get();
    const doc = await PDFDocument.create();
    doc.setTitle(input.title);
    doc.setCreator('VM-Web');
    const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
    const writer = new PdfWriter(doc, fonts, club.clubName, await this.embedLogo(doc, club.logoFileKey, club.logoMime));

    writer.newPage();
    writer.write(writer.lines(input.title, 18, writer.contentWidth, fonts.bold), { size: 18, font: fonts.bold, gap: input.subtitle ? 2 : 10 });
    if (input.subtitle) writer.write(writer.lines(input.subtitle, 11, writer.contentWidth), { size: 11, color: MUTED, gap: 10 });
    for (const block of input.blocks) {
      if (block.kind === 'heading') {
        writer.ensure(40);
        writer.write(writer.lines(block.text, 12, writer.contentWidth, fonts.bold), { size: 12, font: fonts.bold, gap: 4 });
      } else if (block.kind === 'paragraph') {
        writer.write(writer.lines(block.text, 10, writer.contentWidth), { size: 10, gap: 8 });
      } else {
        writer.table(block);
      }
    }
    writer.footer(input.createdOn);
    return doc.save();
  }

  async branding(doc: PDFDocument): Promise<{ clubName: string; logo: PDFImage | null }> {
    const club = await this.settings.get();
    return { clubName: club.clubName, logo: await this.embedLogo(doc, club.logoFileKey, club.logoMime) };
  }

  async xlsx(sheets: readonly XlsxSheet[]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'VM-Web';
    const taken = new Set<string>();
    for (const sheet of sheets) {
      const name = excelSheetName(sheet.name, taken);
      taken.add(name.toLowerCase());
      const worksheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
      worksheet.columns = sheet.columns.map((c) => ({ header: c.header, width: c.width ?? Math.max(10, c.header.length + 2) }));
      worksheet.getRow(1).font = { bold: true };
      worksheet.addRows(sheet.rows.map((row) => [...row]));
    }
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  private async embedLogo(doc: PDFDocument, key: string | null, mime: string | null): Promise<PDFImage | null> {
    if (!key || (mime !== 'image/png' && mime !== 'image/jpeg')) return null;
    try {
      const bytes = await streamToBuffer(await this.storage.read(key));
      return mime === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    } catch {
      return null;
    }
  }
}
