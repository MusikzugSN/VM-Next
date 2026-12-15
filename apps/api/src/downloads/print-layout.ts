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

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function shownSize(box: { width: number; height: number }, rotation: number): { width: number; height: number } {
  const r = ((rotation % 360) + 360) % 360;
  return r === 90 || r === 270 ? { width: box.height, height: box.width } : { width: box.width, height: box.height };
}

export function placeInBox(box: { width: number; height: number }, rotation: number, target: Box): Omit<Placement, 'page'> {
  const r = ((rotation % 360) + 360) % 360;
  const shown = shownSize(box, rotation);
  const scale = Math.min(target.width / shown.width, target.height / shown.height);
  const X = target.x + (target.width - shown.width * scale) / 2;
  const Y = target.y + (target.height - shown.height * scale) / 2;
  const w = box.width * scale;
  const h = box.height * scale;
  switch (r) {
    case 90:
      return { x: X, y: Y + w, scale, rotate: -90 };
    case 180:
      return { x: X + w, y: Y + h, scale, rotate: -180 };
    case 270:
      return { x: X + h, y: Y, scale, rotate: -270 };
    default:
      return { x: X, y: Y, scale, rotate: 0 };
  }
}

export function placePage(box: { width: number; height: number }, rotation: number, paper: PaperFormat = 'a4'): Placement {
  const sheet = PAPER[paper];
  const shown = shownSize(box, rotation);
  const page = shown.width > shown.height ? { width: sheet.height, height: sheet.width } : { width: sheet.width, height: sheet.height };
  return { page, ...placeInBox(box, rotation, { x: MARGIN, y: MARGIN, width: page.width - 2 * MARGIN, height: page.height - 2 * MARGIN }) };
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
