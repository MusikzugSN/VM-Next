import { MARCH_CARD_MM, MARCH_INSET_MM, mmToPt } from '@vm-web/shared';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { buildMarchBlockPdf, contentBox, cropMarks, cutAndStack, MARCH_CELLS, marchCards, marchCardsFor, marchDuplex, type MarchCard } from './march-layout';
import { A4, placeInBox } from './print-layout';

const card = (document: number, front = 0, back: number | null = null): MarchCard => ({ document, front, back });
const ids = (sheet: { top: MarchCard | null; bottom: MarchCard | null }) => [sheet.top?.document ?? null, sheet.bottom?.document ?? null];

describe('marchCards (D-6, D-8)', () => {
  it('counts one card per page single-sided and one per two pages double-sided', () => {
    expect([1, 2, 3, 4].map((p) => marchCardsFor(p, 'duplex'))).toEqual([1, 1, 2, 2]);
    expect([1, 2, 3, 4].map((p) => marchCardsFor(p, 'simplex'))).toEqual([1, 2, 3, 4]);
  });

  it('puts the next page on the back and leaves the last back empty for an odd page count', () => {
    expect(marchCards([{ pages: 3, mode: 'duplex' }])).toEqual([card(0, 0, 1), card(0, 2, null)]);
    expect(marchCards([{ pages: 2, mode: 'simplex' }])).toEqual([card(0, 0), card(0, 1)]);
  });

  it('starts each piece on a new card, also after an odd page count', () => {
    const cards = marchCards([
      { pages: 1, mode: 'duplex' },
      { pages: 2, mode: 'duplex' },
      { pages: 1, mode: 'simplex' },
    ]);
    expect(cards).toEqual([card(0, 0, null), card(1, 0, 1), card(2, 0)]);
  });

  it('prints double-sided as soon as one piece is double-sided', () => {
    expect(marchDuplex([{ mode: 'simplex' }, { mode: 'duplex' }])).toBe(true);
    expect(marchDuplex([{ mode: 'simplex' }])).toBe(false);
  });
});

describe('cutAndStack (D-8)', () => {
  it('puts card k on top and card N+k below, so one cut keeps the order', () => {
    const [block] = cutAndStack([0, 1, 2, 3].map((d) => card(d)));
    expect(block.sheets.map(ids)).toEqual([
      [0, 2],
      [1, 3],
    ]);
  });

  it('leaves the last lower cell empty for an odd number of cards', () => {
    const [block] = cutAndStack([0, 1, 2, 3, 4].map((d) => card(d)));
    expect(block.sheets.map(ids)).toEqual([
      [0, 3],
      [1, 4],
      [2, null],
    ]);
  });

  it('splits into blocks of at most the given number of sheets', () => {
    const blocks = cutAndStack(
      Array.from({ length: 9 }, (_, d) => card(d)),
      2,
    );
    expect(blocks.map((b) => b.firstSheet)).toEqual([1, 3, 5]);
    expect(blocks.map((b) => b.sheets.map(ids))).toEqual([
      [
        [0, 2],
        [1, 3],
      ],
      [
        [4, 6],
        [5, 7],
      ],
      [[8, null]],
    ]);
  });
});

describe('march geometry (D-8)', () => {
  const width = mmToPt(MARCH_CARD_MM.width);
  const height = mmToPt(MARCH_CARD_MM.height);

  it('has two cells of exactly the card size, stacked and centred on A4 portrait', () => {
    for (const cell of [MARCH_CELLS.top, MARCH_CELLS.bottom]) {
      expect(cell.width).toBeCloseTo(width, 5);
      expect(cell.height).toBeCloseTo(height, 5);
      expect(cell.x).toBeCloseTo((A4.width - width) / 2, 5);
    }
    expect(MARCH_CELLS.top.y).toBeCloseTo(A4.height / 2, 5);
    expect(MARCH_CELLS.bottom.y + height).toBeCloseTo(A4.height / 2, 5);
  });

  it('keeps cells centred horizontally, so backs flipped on the long edge lie behind their fronts', () => {
    const { x, width: w } = MARCH_CELLS.top;
    expect(A4.width - (x + w)).toBeCloseTo(x, 5);
  });

  it('fits a whole A4 page into the card minus the inset, centred, also rotated', () => {
    const inner = contentBox(MARCH_CELLS.top);
    expect(inner.width).toBeCloseTo(width - 2 * mmToPt(MARCH_INSET_MM), 5);
    for (const [box, rotation] of [
      [{ width: A4.height, height: A4.width }, 0],
      [{ width: A4.width, height: A4.height }, 0],
      [{ width: A4.width, height: A4.height }, 90],
    ] as const) {
      const p = placeInBox(box, rotation, inner);
      const shown = rotation === 90 ? { width: box.height, height: box.width } : box;
      expect(shown.width * p.scale).toBeLessThanOrEqual(inner.width + 0.01);
      expect(shown.height * p.scale).toBeLessThanOrEqual(inner.height + 0.01);
    }
    expect(placeInBox({ width: A4.height, height: A4.width }, 0, inner).scale).toBeCloseTo(Math.min(inner.width / A4.height, inner.height / A4.width), 5);
  });

  it('draws crop marks outside the cells and at least 5 mm from the sheet edge', () => {
    const edge = mmToPt(5);
    const block = { left: MARCH_CELLS.top.x, right: MARCH_CELLS.top.x + width, bottom: MARCH_CELLS.bottom.y, top: MARCH_CELLS.top.y + height };
    for (const m of cropMarks()) {
      for (const [x, y] of [
        [m.x1, m.y1],
        [m.x2, m.y2],
      ]) {
        expect(x).toBeGreaterThanOrEqual(edge);
        expect(x).toBeLessThanOrEqual(A4.width - edge);
        expect(y).toBeGreaterThanOrEqual(edge);
        expect(y).toBeLessThanOrEqual(A4.height - edge);
        const insideX = x > block.left + 0.01 && x < block.right - 0.01;
        const insideY = y > block.bottom + 0.01 && y < block.top - 0.01;
        expect(insideX && insideY).toBe(false);
      }
    }
  });
});

describe('buildMarchBlockPdf (D-8)', () => {
  async function source(pages: number): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < pages; i++) doc.addPage([A4.height, A4.width]).drawText(`Seite ${i + 1}`, { x: 50, y: 50, size: 24, font, color: rgb(0, 0, 0) });
    return doc.save();
  }

  it('builds A4 portrait sheets with fronts and backs when double-sided', async () => {
    const [block] = cutAndStack(marchCards([{ pages: 3, mode: 'duplex' }, { pages: 1, mode: 'duplex' }]));
    const built = await buildMarchBlockPdf(block, new Map([[0, await source(3)], [1, await source(1)]]), true);
    expect(built.pageCount).toBe(4);
    const out = await PDFDocument.load(built.bytes);
    for (const page of out.getPages()) {
      expect(page.getWidth()).toBeCloseTo(A4.width, 1);
      expect(page.getHeight()).toBeCloseTo(A4.height, 1);
    }
  });

  it('builds one page per sheet when single-sided', async () => {
    const [block] = cutAndStack(marchCards([{ pages: 3, mode: 'simplex' }]));
    const built = await buildMarchBlockPdf(block, new Map([[0, await source(3)]]), false);
    expect(built.pageCount).toBe(2);
  });
});
