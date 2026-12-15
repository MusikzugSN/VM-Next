import { MARCH_BLOCK_SHEETS, MARCH_CARD_MM, MARCH_CROP_MARK_MM, MARCH_INSET_MM, mmToPt, type PrintMode } from '@vm-web/shared';
import { degrees, PDFDocument, rgb, type PDFEmbeddedPage, type PDFPage } from 'pdf-lib';
import { A4, placeInBox, type Box } from './print-layout';

export interface MarchCard {
  document: number;
  front: number;
  back: number | null;
}

export interface MarchSheet {
  top: MarchCard | null;
  bottom: MarchCard | null;
}

export interface MarchBlock {
  firstSheet: number;
  sheets: MarchSheet[];
}

export function marchCardsFor(pages: number, mode: PrintMode): number {
  return mode === 'duplex' ? Math.ceil(pages / 2) : pages;
}

export function marchCards(documents: readonly { pages: number; mode: PrintMode }[]): MarchCard[] {
  return documents.flatMap((doc, document) =>
    Array.from({ length: marchCardsFor(doc.pages, doc.mode) }, (_, i) => {
      if (doc.mode === 'simplex') return { document, front: i, back: null };
      const back = 2 * i + 1;
      return { document, front: 2 * i, back: back < doc.pages ? back : null };
    }),
  );
}

export function cutAndStack(cards: readonly MarchCard[], blockSheets = MARCH_BLOCK_SHEETS): MarchBlock[] {
  const blocks: MarchBlock[] = [];
  let firstSheet = 1;
  for (let start = 0; start < cards.length; start += 2 * blockSheets) {
    const chunk = cards.slice(start, start + 2 * blockSheets);
    const count = Math.ceil(chunk.length / 2);
    const sheets = Array.from({ length: count }, (_, k) => ({ top: chunk[k] ?? null, bottom: chunk[count + k] ?? null }));
    blocks.push({ firstSheet, sheets });
    firstSheet += count;
  }
  return blocks;
}

export function marchDuplex(documents: readonly { mode: PrintMode }[]): boolean {
  return documents.some((d) => d.mode === 'duplex');
}

const CARD = { width: mmToPt(MARCH_CARD_MM.width), height: mmToPt(MARCH_CARD_MM.height) };
const LEFT = (A4.width - CARD.width) / 2;
const MIDDLE = A4.height / 2;

export const MARCH_CELLS: { top: Box; bottom: Box } = {
  top: { x: LEFT, y: MIDDLE, width: CARD.width, height: CARD.height },
  bottom: { x: LEFT, y: MIDDLE - CARD.height, width: CARD.width, height: CARD.height },
};

export function contentBox(cell: Box): Box {
  const inset = mmToPt(MARCH_INSET_MM);
  return { x: cell.x + inset, y: cell.y + inset, width: cell.width - 2 * inset, height: cell.height - 2 * inset };
}

export interface CropMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function cropMarks(): CropMark[] {
  const offset = mmToPt(MARCH_CROP_MARK_MM.offset);
  const length = mmToPt(MARCH_CROP_MARK_MM.length);
  const left = MARCH_CELLS.top.x;
  const right = left + CARD.width;
  const top = MARCH_CELLS.top.y + CARD.height;
  const bottom = MARCH_CELLS.bottom.y;
  const vertical = [left, right].flatMap((x) => [
    { x1: x, y1: top + offset, x2: x, y2: top + offset + length },
    { x1: x, y1: bottom - offset, x2: x, y2: bottom - offset - length },
  ]);
  const horizontal = [top, MIDDLE, bottom].flatMap((y) => [
    { x1: left - offset, y1: y, x2: left - offset - length, y2: y },
    { x1: right + offset, y1: y, x2: right + offset + length, y2: y },
  ]);
  return [...vertical, ...horizontal];
}

export async function buildMarchBlockPdf(block: MarchBlock, sources: ReadonlyMap<number, Uint8Array>, duplex: boolean): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const out = await PDFDocument.create();
  const loaded = new Map<number, PDFDocument>();
  for (const [document, bytes] of sources) loaded.set(document, await PDFDocument.load(bytes, { updateMetadata: false }));
  const embedded = new Map<string, PDFEmbeddedPage | null>();

  const embed = async (document: number, pageIndex: number | null): Promise<{ page: PDFEmbeddedPage; rotation: number; width: number; height: number } | null> => {
    if (pageIndex === null) return null;
    const src = loaded.get(document);
    const srcPage = src && pageIndex < src.getPageCount() ? src.getPage(pageIndex) : null;
    if (!srcPage) return null;
    const crop = srcPage.getCropBox();
    const key = `${document}:${pageIndex}`;
    if (!embedded.has(key)) {
      embedded.set(key, await out.embedPage(srcPage, { left: crop.x, bottom: crop.y, right: crop.x + crop.width, top: crop.y + crop.height }));
    }
    const page = embedded.get(key);
    return page ? { page, rotation: srcPage.getRotation().angle, width: crop.width, height: crop.height } : null;
  };

  const draw = async (target: PDFPage, card: MarchCard | null, side: 'front' | 'back', cell: Box) => {
    if (!card) return;
    const source = await embed(card.document, side === 'front' ? card.front : card.back);
    if (!source) return;
    const p = placeInBox(source, source.rotation, contentBox(cell));
    target.drawPage(source.page, { x: p.x, y: p.y, xScale: p.scale, yScale: p.scale, rotate: degrees(p.rotate) });
  };

  for (const sheet of block.sheets) {
    const front = out.addPage([A4.width, A4.height]);
    await draw(front, sheet.top, 'front', MARCH_CELLS.top);
    await draw(front, sheet.bottom, 'front', MARCH_CELLS.bottom);
    for (const mark of cropMarks()) {
      front.drawLine({ start: { x: mark.x1, y: mark.y1 }, end: { x: mark.x2, y: mark.y2 }, thickness: 0.3, color: rgb(0, 0, 0) });
    }
    if (!duplex) continue;
    const back = out.addPage([A4.width, A4.height]);
    await draw(back, sheet.top, 'back', MARCH_CELLS.top);
    await draw(back, sheet.bottom, 'back', MARCH_CELLS.bottom);
  }
  return { bytes: await out.save(), pageCount: out.getPageCount() };
}
