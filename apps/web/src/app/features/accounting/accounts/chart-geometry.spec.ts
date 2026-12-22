import { chartOf, nearestPoint, niceStep } from './chart-geometry';

const items = [
  { date: '2026-01-01', balanceCents: 100_000 },
  { date: '2026-02-01', balanceCents: -20_000 },
  { date: '2026-03-01', balanceCents: 50_000 },
];

describe('balance chart', () => {
  it('uses round steps', () => {
    expect([niceStep(100), niceStep(120_000), niceStep(1_000_000)]).toEqual([50, 50_000, 500_000]);
  });

  it('keeps zero inside the axis and draws steps up to today', () => {
    const chart = chartOf(items, '2026-04-01');
    expect(chart.ticks.map((tick) => tick.cents)).toEqual([-50_000, 0, 50_000, 100_000]);
    expect(chart.points[1].y).toBeGreaterThan(chart.zeroY);
    expect(chart.path.endsWith(`H${chart.right}`)).toBe(true);
    expect(chart.points[2].x).toBeLessThan(chart.right);
  });

  it('survives an account with a single balance', () => {
    const chart = chartOf([{ date: '2026-01-01', balanceCents: 0 }], '2026-01-01');
    expect(chart.path).not.toContain('NaN');
  });

  it('shows the balance that was valid at the pointer', () => {
    const { points } = chartOf(items, '2026-04-01');
    expect(nearestPoint(points, points[1].x + 1)?.balanceCents).toBe(-20_000);
    expect(nearestPoint(points, 0)?.balanceCents).toBe(100_000);
  });
});
