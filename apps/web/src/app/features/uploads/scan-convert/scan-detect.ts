export type Matrix = readonly [number, number, number, number, number, number];

export interface ScanOps {
  save: number;
  restore: number;
  transform: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  images: readonly number[];
}

export const SCAN_COVERAGE = 0.5;

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function imageCoverage(ctm: Matrix, page: readonly [number, number, number, number]): number {
  const corners = [apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const [px0, py0, px1, py1] = [Math.min(page[0], page[2]), Math.min(page[1], page[3]), Math.max(page[0], page[2]), Math.max(page[1], page[3])];
  const width = Math.max(0, Math.min(Math.max(...xs), px1) - Math.max(Math.min(...xs), px0));
  const height = Math.max(0, Math.min(Math.max(...ys), py1) - Math.max(Math.min(...ys), py0));
  const area = (px1 - px0) * (py1 - py0);
  return area > 0 ? (width * height) / area : 0;
}

function asMatrix(value: unknown): Matrix | null {
  if (!value || typeof value !== 'object' || !('length' in value) || (value as ArrayLike<unknown>).length !== 6) return null;
  const m = Array.from(value as ArrayLike<unknown>, Number);
  return m.every(Number.isFinite) ? (m as unknown as Matrix) : null;
}

export function isScanPage(fnArray: ArrayLike<number>, argsArray: ArrayLike<unknown>, ops: ScanOps, view: readonly [number, number, number, number]): boolean {
  const stack: Matrix[] = [];
  let ctm = IDENTITY;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] as unknown[] | null;
    if (fn === ops.save) stack.push(ctm);
    else if (fn === ops.restore) ctm = stack.pop() ?? IDENTITY;
    else if (fn === ops.transform) {
      const m = asMatrix(args);
      if (m) ctm = multiply(m, ctm);
    } else if (fn === ops.paintFormXObjectBegin) {
      stack.push(ctm);
      const m = asMatrix(args?.[0]);
      if (m) ctm = multiply(m, ctm);
    } else if (fn === ops.paintFormXObjectEnd) ctm = stack.pop() ?? IDENTITY;
    else if (ops.images.includes(fn) && imageCoverage(ctm, view) >= SCAN_COVERAGE) return true;
  }
  return false;
}
