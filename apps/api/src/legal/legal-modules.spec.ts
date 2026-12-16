import { FULL_IMPRINT, FULL_PRIVACY, TEST_AUTHORITIES } from '../testing/legal-fixtures';
import { buildLegalContext } from './legal-context';
import { markdownToHtml } from './legal-markdown';
import { activeModules, composePrivacyTemplate, LEGAL_MODULES } from './legal-modules';
import { parseTemplate, renderTemplate } from './legal-renderer';
import { loadShippedTemplate } from './legal-templates';

const privacyTemplate = loadShippedTemplate('privacy');

function renderPrivacy(membersInUse: boolean): string {
  const active = activeModules({ membersInUse });
  const context = buildLegalContext({
    imprint: FULL_IMPRINT,
    privacy: FULL_PRIVACY,
    authority: TEST_AUTHORITIES.BW,
    activeModules: active,
    memberFields: [],
    session: { idleDays: 14, maxDays: 90 },
    asOf: '2026-11-24',
    templateVersion: privacyTemplate.version,
  });
  return markdownToHtml(renderTemplate(parseTemplate(composePrivacyTemplate(privacyTemplate, active)), context).markdown);
}

describe('legal modules (S-7)', () => {
  it('registers base first and the prepared modules', () => {
    expect(LEGAL_MODULES.map((m) => m.key)).toEqual(['base', 'library', 'print-service', 'members', 'notifications']);
  });

  it('base, library and the print service are always active, every member may use it (D-3, D-7)', () => {
    expect(activeModules({ membersInUse: false })).toEqual(['base', 'library', 'print-service']);
  });

  it('adds the member section as soon as members are kept and never notifications yet (V-26)', () => {
    expect(activeModules({ membersInUse: true })).toEqual(['base', 'library', 'print-service', 'members']);
    expect(activeModules({ membersInUse: true })).not.toContain('notifications');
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
