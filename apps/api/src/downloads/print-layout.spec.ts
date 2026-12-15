import { degrees, PDFDocument } from 'pdf-lib';
import { A4, buildSingleDocumentPdf, MARGIN, mediaFor, PAPER, placePage, printRoute, sheetsFor, sidesFor } from './print-layout';

describe('sheetsFor and sidesFor (D-6)', () => {
  it('counts sheets per piece by its print mode', () => {
    expect(sheetsFor(3, 'duplex')).toBe(2);
    expect(sheetsFor(2, 'duplex')).toBe(1);
    expect(sheetsFor(3, 'simplex')).toBe(3);
  });

  it('turns along the short edge for landscape pieces', () => {
    expect(sidesFor('simplex', 'landscape')).toBe('one-sided');
    expect(sidesFor('duplex', 'portrait')).toBe('two-sided-long-edge');
    expect(sidesFor('duplex', 'landscape')).toBe('two-sided-short-edge');
  });
});

describe('printRoute (D-2, D-3)', () => {
  it('uses the browser up to the page limit and the print service above it', () => {
    expect(printRoute(10, 10)).toBe('browser');
    expect(printRoute(11, 10)).toBe('print-service');
  });
});

describe('placePage (D-1)', () => {
  const portrait = { width: 600, height: 800 };
  const inside = (p: ReturnType<typeof placePage>, shown: { width: number; height: number }) => {
    const w = shown.width * p.scale;
    const h = shown.height * p.scale;
    const left = (p.page.width - w) / 2;
    const bottom = (p.page.height - h) / 2;
    return { left, bottom, right: left + w, top: bottom + h };
  };

  it('fits a portrait page into A4 with margins, centred', () => {
    const p = placePage(portrait, 0);
    expect(p.page).toEqual({ width: A4.width, height: A4.height });
    expect(p.rotate).toBe(0);
    const box = inside(p, portrait);
    expect(box.left).toBeGreaterThanOrEqual(MARGIN - 0.01);
    expect(box.bottom).toBeGreaterThanOrEqual(MARGIN - 0.01);
    expect(p.x).toBeCloseTo(box.left);
    expect(p.y).toBeCloseTo(box.bottom);
  });

  it('fits pages onto A3 portrait or landscape with the same margins (D-1, D-6)', () => {
    const p = placePage(portrait, 0, 'a3');
    expect(p.page).toEqual({ width: PAPER.a3.width, height: PAPER.a3.height });
    expect(p.scale).toBeGreaterThan(placePage(portrait, 0, 'a4').scale);
    const box = inside(p, portrait);
    expect(Math.min(box.left, box.bottom)).toBeGreaterThanOrEqual(MARGIN - 0.01);
    expect(placePage({ width: 842, height: 595 }, 0, 'a3').page).toEqual({ width: PAPER.a3.height, height: PAPER.a3.width });
    expect([mediaFor('a4'), mediaFor('a3')]).toEqual(['A4', 'A3']);
  });

  it('puts landscape pages on A4 landscape', () => {
    expect(placePage({ width: 842, height: 595 }, 0).page).toEqual({ width: A4.height, height: A4.width });
    expect(placePage(portrait, 90).page).toEqual({ width: A4.height, height: A4.width });
  });

  it.each([
    [90, -90],
    [180, -180],
    [270, -270],
  ])('moves the origin so that a page rotated by %i° lands in the box', (rotation, rotate) => {
    const p = placePage(portrait, rotation);
    expect(p.rotate).toBe(rotate);
    const shown = rotation === 180 ? portrait : { width: portrait.height, height: portrait.width };
    const box = inside(p, shown);
    const w = portrait.width * p.scale;
    const h = portrait.height * p.scale;
    const rad = (rotate * Math.PI) / 180;
    const corners = [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ].map(([cx, cy]) => [p.x + cx * Math.cos(rad) - cy * Math.sin(rad), p.y + cx * Math.sin(rad) + cy * Math.cos(rad)]);
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    expect(Math.min(...xs)).toBeCloseTo(box.left);
    expect(Math.max(...xs)).toBeCloseTo(box.right);
    expect(Math.min(...ys)).toBeCloseTo(box.bottom);
    expect(Math.max(...ys)).toBeCloseTo(box.top);
  });
});

describe('buildSingleDocumentPdf (D-1)', () => {
  async function doc(pages: number, opts: { rotate?: number; size?: [number, number] } = {}) {
    const d = await PDFDocument.create();
    for (let i = 0; i < pages; i++) {
      const page = d.addPage(opts.size ?? [600, 800]);
      page.drawText(`Seite ${i + 1}`, { x: 40, y: 40 });
      if (opts.rotate) page.setRotation(degrees(opts.rotate));
    }
    return d.save();
  }

  it('places every page of one piece on A4 without blank pages', async () => {
    const { bytes, pageCount, orientation } = await buildSingleDocumentPdf(await doc(3));
    expect(pageCount).toBe(3);
    expect(orientation).toBe('portrait');
    const out = await PDFDocument.load(bytes);
    expect(out.getPages().every((p) => p.getSize().width === A4.width && p.getRotation().angle === 0)).toBe(true);
  });

  it('lays a piece out on A3 when its rule asks for it', async () => {
    const { bytes } = await buildSingleDocumentPdf(await doc(1), 'a3');
    const [page] = (await PDFDocument.load(bytes)).getPages();
    expect(page.getSize()).toEqual({ width: PAPER.a3.width, height: PAPER.a3.height });
  });

  it('reports landscape for landscape and rotated pieces', async () => {
    expect((await buildSingleDocumentPdf(await doc(2, { size: [842, 595] }))).orientation).toBe('landscape');
    expect((await buildSingleDocumentPdf(await doc(1, { rotate: 90 }))).orientation).toBe('landscape');
  });
});
