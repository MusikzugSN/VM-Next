import { RULE_SINCE_ALWAYS, type SaveRuleBody } from '@vm-web/shared';
import { DEFAULT_HONOR_RULES } from './honor-defaults';
import { applyPlan, type RulePlan, type RuleRow } from './rules.repository';
import { assembleStatute, newRuleKey, overlaps, planDelete, planSave, seedRows, statuteValid, versionState } from './rules-model';
import { DEFAULT_STATUTE_CONTENT } from './statute-defaults';

let n = 0;
const id = () => `id-${++n}`;
const seeded = () => seedRows(DEFAULT_STATUTE_CONTENT, DEFAULT_HONOR_RULES, id).statute;
const today = '2026-06-01';

function plan(rows: RuleRow[], body: Partial<SaveRuleBody> & Pick<SaveRuleBody, 'kind' | 'data'>): RulePlan {
  const result = planSave(rows, { key: null, mode: 'from', versionId: null, validFrom: today, validTo: null, ...body } as SaveRuleBody, 'new');
  if (typeof result === 'string') throw new Error(result);
  return result;
}

describe('rules model', () => {
  it('assembles the default statute from seeded rules for any day', () => {
    expect(assembleStatute(seeded(), '1950-01-01', DEFAULT_STATUTE_CONTENT)).toEqual(DEFAULT_STATUTE_CONTENT);
    expect(statuteValid(seeded(), today, DEFAULT_STATUTE_CONTENT)).toBe(true);
  });

  it('ends the latest version on the day before a new one', () => {
    const rows = seeded();
    const result = applyPlan(rows, plan(rows, { kind: 'voting', validFrom: '2027-01-01', data: { minAge: 18 } }));
    expect(result.filter((r) => r.kind === 'voting').map((r) => [r.validFrom, r.validTo])).toEqual([
      [RULE_SINCE_ALWAYS, '2026-12-31'],
      ['2027-01-01', null],
    ]);
    expect(assembleStatute(result, '2026-12-31', DEFAULT_STATUTE_CONTENT).voting.minAge).toBe(DEFAULT_STATUTE_CONTENT.voting.minAge);
    expect(assembleStatute(result, '2027-01-01', DEFAULT_STATUTE_CONTENT).voting.minAge).toBe(18);
  });

  it('refuses a new version that does not start after the latest', () => {
    const rows = seeded();
    expect(planSave(rows, { kind: 'voting', key: null, mode: 'from', versionId: null, validFrom: RULE_SINCE_ALWAYS, validTo: null, data: { minAge: 18 } }, 'new')).toBe('order');
  });

  it('keeps an ended version ended when the new one starts later', () => {
    const rows = seeded().map((r) => (r.kind === 'voting' ? { ...r, validTo: '2026-03-31' } : r));
    expect(plan(rows, { kind: 'voting', validFrom: '2026-06-01', data: { minAge: 18 } }).update).toEqual([]);
  });

  it('derives a free key from the name of a new rule', () => {
    expect(newRuleKey('model', 'Fördernde Mitglieder', [])).toBe('foerdernde-mitglieder');
    expect(newRuleKey('model', 'Aktiv', ['aktiv', 'aktiv-2'])).toBe('aktiv-3');
    expect(newRuleKey('model', '', [])).toBe('model');
    expect(newRuleKey('model', '  (Aktiv) & Passiv! ', [])).toBe('aktiv-passiv');
    expect(newRuleKey('model', '---', [])).toBe('model');
  });

  it('deletes only planned versions and reopens the previous one', () => {
    const rows = seeded();
    const withPlanned = applyPlan(rows, plan(rows, { kind: 'voting', validFrom: '2027-01-01', data: { minAge: 18 } }));
    const current = withPlanned.find((r) => r.kind === 'voting' && r.validFrom === RULE_SINCE_ALWAYS);
    expect(planDelete(withPlanned, current?.id ?? '', today)).toBe('not-planned');
    const after = applyPlan(withPlanned, planDelete(withPlanned, 'new', today) as RulePlan);
    expect(after.filter((r) => r.kind === 'voting').map((r) => [r.validFrom, r.validTo])).toEqual([[RULE_SINCE_ALWAYS, null]]);
  });

  it('finds overlapping versions of one rule', () => {
    const rows = seeded();
    const voting = rows.find((r) => r.kind === 'voting') as RuleRow;
    expect(overlaps(rows)).toBe(false);
    expect(overlaps([...rows, { ...voting, id: 'x', validFrom: '2027-01-01' }])).toBe(true);
    expect(overlaps([...rows.filter((r) => r !== voting), { ...voting, validTo: '2026-12-31' }, { ...voting, id: 'x', validFrom: '2027-01-01' }])).toBe(false);
  });

  it('rejects rules without the exited status on some day', () => {
    const rows = seeded().map((r) => (r.kind === 'status' && r.key === 'exited' ? { ...r, validTo: today } : r));
    expect(statuteValid(rows, today, DEFAULT_STATUTE_CONTENT)).toBe(false);
  });

  it('names the state of a version relative to today', () => {
    expect(versionState({ validFrom: RULE_SINCE_ALWAYS, validTo: null }, today)).toBe('current');
    expect(versionState({ validFrom: '2027-01-01', validTo: null }, today)).toBe('planned');
    expect(versionState({ validFrom: RULE_SINCE_ALWAYS, validTo: '2026-05-31' }, today)).toBe('past');
  });
});
