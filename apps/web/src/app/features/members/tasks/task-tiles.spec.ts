import type { ChecksSummaryResponse } from '@vm-web/shared';

import { taskTiles } from './task-tiles';

const counts = (current: number, upcoming: number) => ({ current, upcoming });
const violations = { active: true, activeFrom: '2026-10-01', referenceDay: '2027-01-01', limit: counts(2, 0), model: counts(0, 4), proof: counts(0, 1) };
const full: ChecksSummaryResponse = {
  requests: { applications: 3, changes: 2 },
  violations,
  dataQuality: { 'missing-fields': 14, 'invalid-email': 3, 'minor-without-guardian': 2, 'no-membership': 1, 'open-consents': 3 },
  deadlines: { expired: 3, expiring: 5 },
  honors: { year: 2026, due: 4, withoutConsent: 1, proposals: 2 },
  forms: { open: 3, expired: 1 },
};

describe('taskTiles', () => {
  it('builds the six tiles with totals and the largest parts first', () => {
    const tiles = taskTiles(full);
    expect(tiles.map((t) => [t.key, t.total])).toEqual([
      ['requests', 5],
      ['violations', 7],
      ['data-quality', 23],
      ['deadlines', 8],
      ['honors', 6],
      ['forms', 4],
    ]);
    expect(tiles[5].parts).toEqual([
      { key: 'forms.expired', count: 1, tone: 'error' },
      { key: 'forms.open', count: 3, tone: null },
    ]);
    expect(tiles[4].parts).toEqual([
      { key: 'honors.due', count: 4, tone: null },
      { key: 'honors.withoutConsent', count: 1, tone: 'warning' },
      { key: 'honors.proposals', count: 2, tone: null },
    ]);
    const quality = tiles[2];
    expect(quality.parts.map((p) => p.key)).toEqual(['data-quality.missing-fields', 'data-quality.invalid-email', 'data-quality.open-consents']);
    expect(quality.more).toBe(2);
    expect(tiles[1].parts.map((p) => [p.key, p.tone])).toEqual([
      ['violations.limit', 'error'],
      ['violations.model', null],
      ['violations.proof', null],
    ]);
  });

  it('leaves out year-end cases before the check starts and parts without cases', () => {
    const tiles = taskTiles({ ...full, violations: { ...violations, active: false }, deadlines: { expired: 0, expiring: 5 } });
    expect(tiles[1].total).toBe(2);
    expect(tiles[3].parts).toEqual([{ key: 'deadlines.expiring', count: 5, tone: 'warning' }]);
  });

  it('shows only the tiles the person may see', () => {
    const tiles = taskTiles({ requests: { applications: 0, changes: null }, violations: null, dataQuality: null, deadlines: null, honors: null, forms: null });
    expect(tiles).toEqual([{ key: 'requests', path: '/members/tasks/requests', icon: 'lucideInbox', total: 0, parts: [], more: 0 }]);
  });
});
