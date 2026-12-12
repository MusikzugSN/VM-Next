import { RULE_SINCE_ALWAYS, ruleNameTaken, type RuleItem } from '@vm-web/shared';

import { draftFor, endsPreviousOn, newDraft, withMode } from './rule-draft';
import { groupRules, ruleSummary } from './rule-format';

const today = '2026-12-11';
const active = (fee: number | null) => ({ name: 'Aktiv', annualFeeCents: fee, feeIsMinimum: false, dueOn: '01-01', group: null, untilAge: null, successorKey: null });

const model: RuleItem = {
  kind: 'model',
  key: 'active',
  versions: [
    { id: 'a1', validFrom: RULE_SINCE_ALWAYS, validTo: '2026-12-31', state: 'current', data: active(6000) },
    { id: 'a2', validFrom: '2027-01-01', validTo: null, state: 'planned', data: active(7200) },
  ],
};
const voting: RuleItem = { kind: 'voting', key: 'voting', versions: [{ id: 'v1', validFrom: RULE_SINCE_ALWAYS, validTo: null, state: 'current', data: { minAge: 16 } }] };
const ended: RuleItem = { kind: 'exit-reason', key: 'move', versions: [{ id: 'e1', validFrom: RULE_SINCE_ALWAYS, validTo: '2026-06-30', state: 'past', data: { name: 'Umzug' } }] };

describe('rules list', () => {
  it('shows the version valid on the date with a hint on the next change', () => {
    const [membership, rights] = groupRules([model, voting, ended], today);
    expect(membership.group).toBe('membership');
    const row = membership.sections[0].rows[0];
    expect(row.version.id).toBe('a1');
    expect(row.next).toEqual({ validFrom: '2027-01-01', summary: [{ key: 'members.rules.summary.fee', params: { fee: '72 €' } }] });
    expect(row.ended).toBeNull();
    expect(rights.sections[0].rows[0].name).toEqual({ key: 'members.rules.kinds.voting' });
  });

  it('follows the chosen date and hides rules that ended before it', () => {
    const [membership] = groupRules([model, ended], '2027-02-01');
    expect(membership.sections.map((s) => s.kind)).toEqual(['model']);
    expect(membership.sections[0].rows[0]).toMatchObject({ version: { id: 'a2' }, next: null });
    expect(groupRules([ended], '2026-01-01')[0].sections[0].rows[0].ended).toBe('2026-06-30');
  });

  it('summarises a notice period', () => {
    expect(ruleSummary('notice', { amount: 3, unit: 'months', until: 'year-end' })).toEqual([
      { key: 'members.rules.summary.notice.months', params: { amount: 3 } },
      { key: 'members.rules.summary.until.year-end' },
    ]);
  });
});

describe('rule names', () => {
  const taken = { kind: 'exit-reason' as const, key: 'move', validFrom: '2020-01-01', validTo: '2026-06-30', data: { name: 'Umzug' } };
  const own = { kind: 'exit-reason' as const, key: null, validFrom: '2026-01-01', validTo: null, data: { name: ' umzug ' } };

  it('are taken only by another rule of the same kind at the same time', () => {
    expect(ruleNameTaken(own, [taken])).toBe(true);
    expect(ruleNameTaken({ ...own, validFrom: '2026-07-01' }, [taken])).toBe(false);
    expect(ruleNameTaken({ ...own, key: 'move' }, [taken])).toBe(false);
    expect(ruleNameTaken({ ...own, kind: 'status' }, [taken])).toBe(false);
    expect(ruleNameTaken({ ...own, data: { name: ' ' } }, [{ ...taken, data: { name: '' } }])).toBe(false);
  });
});

describe('rule drafts', () => {
  it('starts a new version after the latest one and ends the open version the day before', () => {
    const draft = draftFor(voting, voting.versions[0], today);
    expect(draft).toMatchObject({ mode: 'from', validFrom: today, validTo: null });
    expect(endsPreviousOn(voting, { ...draft, validFrom: '2027-01-01' })).toBe('2026-12-31');
  });

  it('corrects planned and past versions in place', () => {
    expect(draftFor(model, model.versions[1], today)).toMatchObject({ mode: 'correct', versionId: 'a2', validFrom: '2027-01-01' });
    expect(draftFor(model, model.versions[0], today)).toMatchObject({ mode: 'correct', validTo: '2026-12-31' });
    expect(endsPreviousOn(model, draftFor(model, model.versions[0], today))).toBeNull();
  });

  it('switches between a new version and a correction', () => {
    const version = voting.versions[0];
    const corrected = withMode(voting, version, draftFor(voting, version, today), 'correct', today);
    expect(corrected).toMatchObject({ mode: 'correct', validFrom: RULE_SINCE_ALWAYS, validTo: null });
    expect(withMode(voting, version, corrected, 'from', today)).toMatchObject({ mode: 'from', validFrom: today });
  });

  it('creates new rules from today', () => {
    expect(newDraft('status', today)).toEqual({ mode: 'from', versionId: null, validFrom: today, validTo: null, data: { name: '', countsAsActive: false, canVote: false } });
  });
});
