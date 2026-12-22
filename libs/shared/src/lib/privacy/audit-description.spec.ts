import { AUDIT_TEXT_KEYS, describeAudit, type AuditTexts } from './audit-description';
import type { AuditLabels } from './audit.schema';

const same = (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, `<${key}>`]));
const texts: AuditTexts = { blocks: same(AUDIT_TEXT_KEYS.blocks), fields: same(AUDIT_TEXT_KEYS.fields), subjects: same(AUDIT_TEXT_KEYS.subjects), words: same(AUDIT_TEXT_KEYS.words), other: 'Sonstige Änderung' };
const TYPE_ID = '0190a000-0000-7000-8000-000000000001';
const labels: AuditLabels = {
  statuses: { active: 'Aktiv', exited: 'Ausgetreten' },
  exitReasons: { relocation: 'Umzug' },
  models: { family: 'Familie' },
  honors: { gold: 'Goldene Nadel' },
  qualifications: { [TYPE_ID]: 'D1' },
  consents: { [TYPE_ID]: 'Fotos' },
};
const describeEntry = (block: string, field: string | null, oldValue: string | null, newValue: string | null) => {
  const { known, field: text, before, after } = describeAudit({ block, field, oldValue, newValue }, labels, texts);
  return [known, text, before, after];
};

describe('describeAudit (V-25)', () => {
  it.each([
    ['master-data', 'city', 'Ulm', 'Bonn', '<city>', 'Ulm', 'Bonn'],
    ['master-data', 'birthDate', null, '1990-02-01', '<birthDate>', null, '01.02.1990'],
    ['master-data', 'gender', 'male', 'diverse', '<gender>', '<male>', '<diverse>'],
    ['master-data', 'membership', null, 'family', '<membership>', null, 'Familie'],
    ['master-data', 'membership', null, TYPE_ID, '<membership>', null, '<assigned>'],
    ['master-data', 'ensembles', null, '["Orchester","Jugend"]', '<ensembles>', null, 'Orchester, Jugend'],
    ['master-data', 'custom.Größe v1.2', 'M', 'L', 'Größe v1.2', 'M', 'L'],
    ['emergency-contacts', 'emergencyContacts', null, '[{"name":"Eva","phone":"1"},{"name":"Uli","phone":"2"}]', '<emergencyContacts>', null, '<name>: Eva, <phone>: 1; <name>: Uli, <phone>: 2'],
    ['status', 'status.status', 'active', 'exited', '<status-status>', 'Aktiv', 'Ausgetreten'],
    ['exit', 'exit.reason', null, 'relocation', '<exit-reason>', null, 'Umzug'],
    ['exit', 'exit.accountLocked', null, 'true', '<exit-accountLocked>', null, '<true>'],
    ['ensembles', 'ensembles.Jugend', null, 'from 2027-01-01', 'Jugend', null, '<from> 01.01.2027'],
    ['ensembles', 'ensembles.Jugend', 'assigned', 'until before 2027-01-01', 'Jugend', '<assigned>', '<until-before> 01.01.2027'],
    ['consents', 'consent.Fotos', 'open', 'granted', 'Fotos', '<open>', '<granted>'],
    ['mailing', `consent.${TYPE_ID}`, null, 'revoked', '<consent> Fotos', null, '<revoked>'],
    ['qualifications', 'qualification.C 1.5.acquiredOn', null, '2020-05-06', 'C 1.5 · <acquiredOn>', null, '06.05.2020'],
    ['offices', 'office.Vorsitz.validTo', null, '2026-12-31', 'Vorsitz · <validTo>', null, '31.12.2026'],
    ['honors', 'honor.gold', null, 'Goldene Nadel · 2026-01-02', 'Goldene Nadel', null, 'Goldene Nadel · 02.01.2026'],
    ['honors', 'proposal.gold.2026', null, 'agm', '<proposal> Goldene Nadel 2026', null, '<agm>'],
    ['honors', 'proposal.gold.2026.reason', null, 'club', '<proposal> Goldene Nadel 2026 · <reason>', null, 'club'],
    ['membership', 'membership.payer', TYPE_ID, 'other', '<membership-payer>', null, '<reassigned>'],
    ['account', 'account.user', TYPE_ID, null, '<account-user>', '<assigned>', null],
    ['change-requests', 'changeRequest', null, 'city, street', '<changeRequest>', null, '<city>, <street>'],
    ['change-requests', 'changeRequest', 'open', 'scheduled 2027-01-01', '<changeRequest>', '<open>', '<scheduled> 01.01.2027'],
    ['member-import', 'import', null, 'alt.csv: 5 created, 1 updated', '<import>', null, 'alt.csv: 5 <created>, 1 <updated>'],
    ['member-import', 'import', 'alt.csv', 'rolled back', '<import>', 'alt.csv', '<rolled-back>'],
    ['statute', 'status.active.canVote', 'true', 'false', '<status> Aktiv · <canVote>', '<true>', '<false>'],
    ['statute', 'model.family.annualFeeCents', '1200', '1550', '<model> Familie · <annualFeeCents>', '12,00 €', '15,50 €'],
    ['statute', 'voting.voting.minAge', '16', '18', '<voting> · <minAge>', '16', '18'],
    ['statute', 'honor-rule.gold.conditions', null, `[{"type":"qualification","typeId":"${TYPE_ID}"}]`, '<honor-rule> Goldene Nadel · <conditions>', null, '<type>: <qualification>, <typeId>: D1'],
    ['member-fields', 'T-Shirt.required', 'false', 'true', 'T-Shirt · <required>', '<false>', '<true>'],
    ['member-fields', 'T-Shirt', 'Für Bestellungen', null, 'T-Shirt', 'Für Bestellungen', null],
    ['consent-types', `${TYPE_ID}.text`, null, '2027-01-01', 'Fotos · <text>', null, '01.01.2027'],
    ['check-settings', 'yearEndCheckFrom', '10-01', '11-15', '<yearEndCheckFrom>', '01.10.', '15.11.'],
    ['join-settings', 'fields', null, '{"address":"required"}', '<fields>', null, '<address>: <required>'],
    ['join-settings', 'consentTypeIds', '[]', `["${TYPE_ID}"]`, '<consentTypeIds>', null, 'Fotos'],
  ])('%s %s', (block, field, oldValue, newValue, text, before, after) => {
    expect(describeEntry(block, field, oldValue, newValue)).toEqual([true, text, before, after]);
  });

  it('names an unknown field instead of leaving it empty', () => {
    expect(describeEntry('status', 'status.mood', 'a', 'b')).toEqual([false, 'Sonstige Änderung (status.mood)', 'a', 'b']);
    expect(describeAudit({ block: 'new-block', field: null, oldValue: null, newValue: null }, labels, texts)).toMatchObject({ known: false, block: 'Sonstige Änderung (new-block)' });
  });

  it('keeps the raw key when a name is gone', () => {
    expect(describeEntry('status', 'status.status', null, 'honorary')).toEqual([true, '<status-status>', null, 'honorary']);
  });
});
