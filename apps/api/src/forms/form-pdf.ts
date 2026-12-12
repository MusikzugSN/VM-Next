import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { replaceUnsupported, wrapText } from '../members-core/documents/text-layout';
import { QrCode } from './qr/qr-code';

export const A4 = { width: 595.28, height: 841.89, margin: 48 };
export const INK = rgb(0.09, 0.09, 0.11);
export const MUTED = rgb(0.32, 0.32, 0.36);
export const RULE = rgb(0.63, 0.63, 0.67);
export const FILL = rgb(0.96, 0.96, 0.96);

export interface PdfFonts {
  regular: PDFFont;
  bold: PDFFont;
  mono: PDFFont;
}

export async function createFormDocument(title: string): Promise<{ doc: PDFDocument; fonts: PdfFonts }> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator('VM-Web');
  return {
    doc,
    fonts: { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold), mono: await doc.embedFont(StandardFonts.CourierBold) },
  };
}

export class FormPage {
  readonly page: PDFPage;
  y: number;

  constructor(
    doc: PDFDocument,
    readonly fonts: PdfFonts,
  ) {
    this.page = doc.addPage([A4.width, A4.height]);
    this.y = A4.height - A4.margin;
  }

  get width(): number {
    return A4.width - 2 * A4.margin;
  }

  get left(): number {
    return A4.margin;
  }

  clean(value: string, font: PDFFont = this.fonts.regular): string {
    return replaceUnsupported(value, (char) => {
      try {
        font.encodeText(char);
        return true;
      } catch {
        return false;
      }
    });
  }

  wrap(value: string, size: number, width: number, font: PDFFont = this.fonts.regular): string[] {
    return value.split('\n').flatMap((part) => wrapText(this.clean(part, font), width, (s) => font.widthOfTextAtSize(s, size)));
  }

  textHeight(value: string, size: number, width: number, font: PDFFont = this.fonts.regular): number {
    return this.wrap(value, size, width, font).length * size * 1.35;
  }

  text(value: string, options: { x?: number; y?: number; size?: number; width?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; align?: 'left' | 'right' } = {}): number {
    const size = options.size ?? 10;
    const font = options.font ?? this.fonts.regular;
    const width = options.width ?? this.width;
    const x = options.x ?? this.left;
    let y = options.y ?? this.y;
    const lines = this.wrap(value, size, width, font);
    for (const line of lines) {
      const lineX = options.align === 'right' ? x + width - font.widthOfTextAtSize(line, size) : x;
      this.page.drawText(line, { x: lineX, y: y - size, size, font, color: options.color ?? INK });
      y -= size * 1.35;
    }
    if (options.y === undefined) this.y = y;
    return lines.length * size * 1.35;
  }

  gap(height: number): void {
    this.y -= height;
  }

  rule(thickness = 1, color = INK): void {
    this.page.drawLine({ start: { x: this.left, y: this.y }, end: { x: this.left + this.width, y: this.y }, thickness, color });
  }

  box(x: number, y: number, size: number): void {
    this.page.drawRectangle({ x, y: y - size, width: size, height: size, borderColor: INK, borderWidth: 1.2 });
  }

  field(x: number, width: number, label: string, height = 22): void {
    this.page.drawLine({ start: { x, y: this.y - height }, end: { x: x + width, y: this.y - height }, thickness: 0.8, color: INK });
    this.text(label, { x, y: this.y - height - 3, size: 8, width, color: MUTED });
  }

  fieldRow(labels: readonly string[], ratios: readonly number[], height = 22): void {
    const gapX = 14;
    const total = ratios.reduce((a, b) => a + b, 0);
    const usable = this.width - gapX * (labels.length - 1);
    let x = this.left;
    labels.forEach((label, i) => {
      const width = (usable * ratios[i]) / total;
      this.field(x, width, label, height);
      x += width + gapX;
    });
    this.y -= height + 18;
  }

  qr(content: string, x: number, top: number, size: number): void {
    const qr = QrCode.encode(content);
    const quiet = 2;
    const cell = size / (qr.size + quiet * 2);
    this.page.drawRectangle({ x, y: top - size, width: size, height: size, color: rgb(1, 1, 1) });
    for (let row = 0; row < qr.size; row++) {
      for (let col = 0; col < qr.size; col++) {
        if (!qr.isDark(col, row)) continue;
        this.page.drawRectangle({ x: x + (col + quiet) * cell, y: top - (row + quiet + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });
      }
    }
  }

  clubHeader(clubName: string, logo: PDFImage | null, subline: string | null, width = this.width): void {
    let x = this.left;
    if (logo) {
      const scaled = logo.scaleToFit(36, 36);
      this.page.drawImage(logo, { x, y: this.y - scaled.height, width: scaled.width, height: scaled.height });
      x += scaled.width + 10;
    }
    this.text(clubName, { x, y: this.y - 4, size: 12, font: this.fonts.bold, width: width - (x - this.left) });
    if (subline) this.text(subline, { x, y: this.y - 22, size: 8, color: MUTED, width: width - (x - this.left) });
  }

  footer(left: string, right: string): void {
    const size = 8;
    this.page.drawLine({ start: { x: this.left, y: A4.margin }, end: { x: this.left + this.width, y: A4.margin }, thickness: 0.5, color: RULE });
    this.text(left, { y: A4.margin - 4, size, color: MUTED, width: this.width / 2 });
    this.text(right, { x: this.left + this.width / 2, y: A4.margin - 4, size, color: MUTED, width: this.width / 2, align: 'right' });
  }

  room(height: number): boolean {
    return this.y - height >= A4.margin + 20;
  }
}
