export const CHART_WIDTH = 720;
export const CHART_HEIGHT = 240;
const PADDING = { top: 12, right: 12, bottom: 28, left: 84 };
const TICKS = 4;

export interface ChartPoint {
  date: string;
  balanceCents: number;
  x: number;
  y: number;
}

export interface BalanceChartModel {
  points: ChartPoint[];
  path: string;
  zeroY: number;
  ticks: { cents: number; y: number }[];
  start: string;
  end: string;
  left: number;
  right: number;
  bottom: number;
}

const dayOf = (date: string): number => Date.parse(date) / 86_400_000;

export function niceStep(span: number): number {
  const raw = Math.max(1, span / TICKS);
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((factor) => factor * power >= raw) ?? 10) * power;
}

export function chartOf(items: readonly { date: string; balanceCents: number }[], today: string): BalanceChartModel {
  const values = items.map((item) => item.balanceCents);
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
  const step = niceStep(high - low || 10_000);
  const [min, max] = [Math.floor(low / step) * step, Math.max(step, Math.ceil(high / step) * step)];
  const [left, right, bottom] = [PADDING.left, CHART_WIDTH - PADDING.right, CHART_HEIGHT - PADDING.bottom];
  const start = items[0]?.date ?? today;
  const end = [today, items.at(-1)?.date ?? today].sort()[1];
  const days = Math.max(1, dayOf(end) - dayOf(start));
  const x = (date: string) => left + ((dayOf(date) - dayOf(start)) / days) * (right - left);
  const y = (cents: number) => bottom - ((cents - min) / (max - min)) * (bottom - PADDING.top);
  const points = items.map((item) => ({ ...item, x: x(item.date), y: y(item.balanceCents) }));
  const steps = points.map((point, index) => (index === 0 ? `M${point.x} ${point.y}` : `H${point.x}V${point.y}`)).join('');
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => min + index * step).map((cents) => ({ cents, y: y(cents) }));
  return { points, path: points.length ? `${steps}H${right}` : '', zeroY: y(0), ticks, start, end, left, right, bottom };
}

export function nearestPoint(points: readonly ChartPoint[], x: number): ChartPoint | null {
  return points.filter((point) => point.x <= x).at(-1) ?? points[0] ?? null;
}
