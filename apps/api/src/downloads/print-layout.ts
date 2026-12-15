import type { PaperFormat, PrintMedia, PrintMode, PrintSides } from '@vm-web/shared';
import { degrees, PDFDocument } from 'pdf-lib';

export const PAPER = {
  a4: { width: 595.28, height: 841.89 },
  a3: { width: 841.89, height: 1190.55 },
} as const satisfies Record<PaperFormat, { width: number; height: number }>;
export const A4 = PAPER.a4;

export function mediaFor(paper: PaperFormat): PrintMedia {
  return paper === 'a3' ? 'A3' : 'A4';
}
export const MARGIN = (5 / 25.4) * 72;

export type Orientation = 'portrait' | 'landscape';

export function sheetsFor(pages: number, mode: PrintMode): number {
  return mode === 'duplex' ? Math.ceil(pages / 2) : pages;
}

export function sidesFor(mode: PrintMode, orientation: Orientation): PrintSides {
  if (mode === 'simplex') return 'one-sided';
  return orientation === 'landscape' ? 'two-sided-short-edge' : 'two-sided-long-edge';
}

export function printRoute(totalPages: number, pageLimit: number): 'browser' | 'print-service' {
  return totalPages <= pageLimit ? 'browser' : 'print-service';
}

export interface Placement {
  page: { width: number; height: number };
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

export function placePage(box: { width: number; height: number }, rotation: number, paper: PaperFormat = 'a4'): Placement {
  const sheet = PAPER[paper];
  const r = ((rotation % 360) + 360) % 360;
  const sideways = r === 90 || r === 270;
  const shown = sideways ? { width: box.height, height: box.width } : { width: box.width, height: box.height };
  const page = shown.width > shown.height ? { width: sheet.height, height: sheet.width } : { width: sheet.width, height: sheet.height };
  const scale = Math.min((page.width - 2 * MARGIN) / shown.width, (page.height - 2 * MARGIN) / shown.height);
  const X = (page.width - shown.width * scale) / 2;
  const Y = (page.height - shown.height * scale) / 2;
  const w = box.width * scale;
  const h = box.height * scale;
  switch (r) {
    case 90:
      return { page, x: X, y: Y + w, scale, rotate: -90 };
    case 180:
      return { page, x: X + w, y: Y + h, scale, rotate: -180 };
    case 270:
      return { page, x: X + h, y: Y, scale, rotate: -270 };
    default:
      return { page, x: X, y: Y, scale, rotate: 0 };
  }
}

export async function buildSingleDocumentPdf(source: Uint8Array, paper: PaperFormat = 'a4'): Promise<{ bytes: Uint8Array; pageCount: number; orientation: Orientation }> {
  const out = await PDFDocument.create();
  const src = await PDFDocument.load(source, { updateMetadata: false });
  let landscape = 0;
  for (const srcPage of src.getPages()) {
    const crop = srcPage.getCropBox();
    const embedded = await out.embedPage(srcPage, { left: crop.x, bottom: crop.y, right: crop.x + crop.width, top: crop.y + crop.height });
    const p = placePage(crop, srcPage.getRotation().angle, paper);
    if (p.page.width > p.page.height) landscape++;
    out.addPage([p.page.width, p.page.height]).drawPage(embedded, { x: p.x, y: p.y, xScale: p.scale, yScale: p.scale, rotate: degrees(p.rotate) });
  }
  const pageCount = out.getPageCount();
  return { bytes: await out.save(), pageCount, orientation: landscape * 2 > pageCount ? 'landscape' : 'portrait' };
}
