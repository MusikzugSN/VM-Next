import { imageCoverage, isScanPage, multiply, type ScanOps } from './scan-detect';

const OPS: ScanOps = { save: 10, restore: 11, transform: 12, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, images: [85, 86, 83] };
const A4: [number, number, number, number] = [0, 0, 595, 842];

const run = (ops: [number, unknown][]) =>
  isScanPage(
    ops.map(([fn]) => fn),
    ops.map(([, args]) => args),
    OPS,
    A4,
  );

describe('Scan-Erkennung (N-10, N-12)', () => {
  it('treats a page filled by one image as a scan', () => {
    expect(run([[10, null], [12, [595, 0, 0, 842, 0, 0]], [85, ['img', 2480, 3508]], [11, null]])).toBe(true);
  });

  it('ignores a small logo on a vector page', () => {
    expect(run([[10, null], [12, [150, 0, 0, 80, 40, 740]], [85, ['logo', 300, 160]], [11, null], [44, []]])).toBe(false);
  });

  it('follows nested transforms, save and restore', () => {
    const ops: [number, unknown][] = [
      [10, null],
      [12, [0.5, 0, 0, 0.5, 0, 0]],
      [10, null],
      [12, [1190, 0, 0, 1684, 0, 0]],
      [11, null],
      [11, null],
      [12, [100, 0, 0, 100, 0, 0]],
      [86, [{}]],
    ];
    expect(run(ops)).toBe(false);
    expect(run([...ops.slice(0, 4), [85, ['img']]])).toBe(true);
  });

  it('applies the matrix of a form XObject and drops it afterwards', () => {
    expect(run([[74, [[595, 0, 0, 842, 0, 0], [0, 0, 1, 1]]], [83, [{}]], [75, []]])).toBe(true);
    expect(run([[74, [[595, 0, 0, 842, 0, 0], [0, 0, 1, 1]]], [75, []], [85, ['img']]])).toBe(false);
  });

  it('counts only the part of an image on the page', () => {
    expect(imageCoverage([595, 0, 0, 842, 400, 0], A4)).toBeCloseTo(195 / 595);
    expect(imageCoverage(multiply([1, 0, 0, 1, 0, 0], [0, 842, -595, 0, 595, 0]), A4)).toBeCloseTo(1);
  });

  it('finds no scan on pages with paths and text only', () => {
    expect(run([[44, []], [31, []], [10, null], [12, [1, 0, 0, 1, 10, 10]], [11, null]])).toBe(false);
  });
});
