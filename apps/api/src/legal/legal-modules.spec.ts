import { FULL_IMPRINT, FULL_PRIVACY, TEST_AUTHORITIES } from '../testing/legal-fixtures';
import { buildLegalContext } from './legal-context';
import { markdownToHtml } from './legal-markdown';
import { activeModules, composePrivacyTemplate, LEGAL_MODULES } from './legal-modules';
import { parseTemplate, renderTemplate } from './legal-renderer';
import { loadShippedTemplate } from './legal-templates';
import type { LegalAccountingUse, LegalMemberUse } from './legal.store';

const privacyTemplate = loadShippedTemplate('privacy');

function renderPrivacy(membersInUse: boolean, use: Partial<LegalMemberUse> = {}, accounting: LegalAccountingUse | null = null, claimMails = false): string {
  const members = { fields: [], applicationConfirmDays: null, mailing: false, ...use };
  const active = activeModules({ membersInUse, onlineApplication: members.applicationConfirmDays !== null, accountingInUse: accounting !== null, claimMails });
  const context = buildLegalContext({
    imprint: FULL_IMPRINT,
    privacy: FULL_PRIVACY,
    authority: TEST_AUTHORITIES.BW,
    activeModules: active,
    members,
    accounting,
    session: { idleDays: 14, maxDays: 90 },
    asOf: '2026-11-24',
    templateVersion: privacyTemplate.version,
  });
  return markdownToHtml(renderTemplate(parseTemplate(composePrivacyTemplate(privacyTemplate, active)), context).markdown);
}

describe('legal modules (S-7)', () => {
  it('registers base first and the prepared modules', () => {
    expect(LEGAL_MODULES.map((m) => m.key)).toEqual(['base', 'library', 'print-service', 'members', 'accounting', 'notifications']);
  });

  it('base, library and the print service are always active, every member may use it (D-3, D-7)', () => {
    expect(activeModules({ membersInUse: false, onlineApplication: false, accountingInUse: false, claimMails: false })).toEqual(['base', 'library', 'print-service']);
  });

  it('adds the member section as soon as members are kept (V-26)', () => {
    expect(activeModules({ membersInUse: true, onlineApplication: false, claimMails: false, accountingInUse: false })).toEqual(['base', 'library', 'print-service', 'members']);
  });

  it('describes e-mails about claims only while they are sent (BU-19)', () => {
    expect(activeModules({ membersInUse: false, onlineApplication: false, accountingInUse: false, claimMails: true })).toEqual(['base', 'library', 'print-service', 'notifications']);
    expect(renderPrivacy(false)).not.toContain('E-Mail-Benachrichtigungen');
    expect(renderPrivacy(false, {}, null, true)).toContain('<h2>E-Mail-Benachrichtigungen</h2>');
  });

  it('shows the sections of the active modules only', () => {
    expect(renderPrivacy(false)).not.toContain('<h2>Mitgliederverwaltung</h2>');
    expect(renderPrivacy(true)).toContain('<h2>Mitgliederverwaltung</h2>');

    const withPrint = renderPrivacy(false);
    expect(withPrint).toContain('<h2>Notenbereich</h2>');
    expect(withPrint).toContain('<h2>Lokaler Druckservice</h2>');
    expect(withPrint.indexOf('Notenbereich')).toBeLessThan(withPrint.indexOf('Lokaler Druckservice'));
    expect(withPrint.indexOf('<h2>Cookies</h2>')).toBeLessThan(withPrint.indexOf('Notenbereich'));
    expect(withPrint.indexOf('Lokaler Druckservice')).toBeLessThan(withPrint.indexOf('<h2>Empfänger</h2>'));
  });

  it('describes relatives, emergency contacts and the training proof (V-26)', () => {
    const html = renderPrivacy(true);
    for (const text of ['Erziehungsberechtigte', 'Notfallkontakte', 'Ausbildungsnachweis', 'Art. 14 DSGVO']) expect(html).toContain(text);
  });

  it('describes the online application and e-mails only while they are in use (V-31, V-45)', () => {
    const plain = renderPrivacy(true);
    expect(plain).not.toContain('Online-Aufnahmeantrag');
    expect(plain).not.toContain('E-Mails des Vereins');
    const mailing = renderPrivacy(true, { mailing: true });
    expect(mailing).toContain('<h3>E-Mails des Vereins</h3>');
    expect(mailing).not.toContain('Online-Aufnahmeantrag');
    expect(renderPrivacy(true, { mailing: true, applicationConfirmDays: 9 })).toContain('löschen wir nach 9 Tagen');
  });

  it('describes the online application before the first member exists (V-31)', () => {
    expect(renderPrivacy(false, { mailing: true, applicationConfirmDays: 7 })).toContain('<h3>Online-Aufnahmeantrag</h3>');
  });

  it('describes the accounting and its periods only while there is an account (BU-17)', () => {
    const plain = renderPrivacy(true);
    expect(plain).not.toContain('<h2>Buchhaltung</h2>');
    expect(plain).toContain('Eine darüber hinausgehende Weitergabe an Dritte findet nicht statt.');
    expect(plain).not.toContain('Ausgenommen sind Buchungen');
    expect(activeModules({ membersInUse: false, onlineApplication: false, accountingInUse: true, claimMails: false })).toContain('accounting');
    const html = renderPrivacy(false, {}, { claimIbanDays: 45 });
    for (const text of ['<h2>Buchhaltung</h2>', 'Die IBAN löschen wir 45 Tage', 'in der Regel 8 Jahre', 'Ausgenommen sind Buchungen']) expect(html).toContain(text);
    expect(html).not.toContain('Eine darüber hinausgehende Weitergabe');
  });

  it('always contains the base sections', () => {
    const html = renderPrivacy(false);
    for (const heading of ['Verantwortlicher', 'Hosting und Server-Logs', 'Anmeldung über das Vereinskonto', 'Cookies', 'Speicherdauer', 'Ihre Rechte', 'Beschwerderecht']) {
      expect(html).toContain(`<h2>${heading}</h2>`);
    }
  });

  it('composes without the slot left behind', () => {
    expect(composePrivacyTemplate(privacyTemplate, ['base'])).not.toContain('{{> modules}}');
  });
});
