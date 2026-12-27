import { hasAnyAddressPart, type ImprintData, type LegalModuleKey, type LegalPerson, type PrivacyData, RECEIPT_RETENTION_YEARS } from '@vm-web/shared';
import { escapeMarkdownBlock, escapeMarkdownInline, TrustedMarkdown, type TemplateContext } from './legal-renderer';
import type { SupervisoryAuthority } from './supervisory-authorities';
import type { LegalAccountingUse, LegalMemberField, LegalMemberUse } from './legal.store';
import { LEGAL_MODULES } from './legal-modules';

interface LegalContextInput {
  imprint: ImprintData;
  privacy: PrivacyData;
  authority: SupervisoryAuthority | undefined;
  activeModules: readonly LegalModuleKey[];
  members: LegalMemberUse;
  accounting: LegalAccountingUse | null;
  session: { idleDays: number; maxDays: number };
  asOf: string;
  templateVersion: number;
}

const regionNames = new Intl.DisplayNames(['de'], { type: 'region' });

export function countryName(code: string | null): string | null {
  if (!code) return null;
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function germanDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function link(url: string): TrustedMarkdown {
  if (!/^https?:\/\/[^\s<>()]+$/i.test(url)) return new TrustedMarkdown(escapeMarkdownInline(url));
  return new TrustedMarkdown(`[${escapeMarkdownInline(url)}](${url})`);
}

const has = (v: string | null | undefined): v is string => !!v && v.trim() !== '';

function contactLines(email: string | null, phone: string | null): TrustedMarkdown | null {
  const lines = [has(phone) ? `Telefon: ${escapeMarkdownInline(phone)}` : null, has(email) ? `E-Mail: ${escapeMarkdownInline(email)}` : null].filter(Boolean);
  return lines.length ? new TrustedMarkdown(lines.join('\n')) : null;
}

function personList(persons: readonly LegalPerson[]): TrustedMarkdown | null {
  if (!persons.length) return null;
  const blocks = persons.map((p) => {
    const lines = [`${escapeMarkdownInline(p.name)}, ${escapeMarkdownInline(p.role)}`];
    const a = p.address;
    if (a && (has(a.street) || has(a.postalCode) || has(a.city))) {
      lines.push(escapeMarkdownInline([a.street, [a.postalCode, a.city].filter(has).join(' ')].filter(has).join(', ')));
    }
    const contact = contactLines(p.email, p.phone);
    if (contact) lines.push(contact.markdown);
    return lines.join('\n');
  });
  return new TrustedMarkdown(blocks.join('\n\n'));
}

function memberFieldList(fields: readonly LegalMemberField[]): TrustedMarkdown | null {
  if (!fields.length) return null;
  return new TrustedMarkdown(fields.map((f) => `- **${escapeMarkdownInline(f.name)}**: ${escapeMarkdownInline(f.purpose)}`).join('\n'));
}

export function buildLegalContext(input: LegalContextInput): TemplateContext {
  const { imprint, privacy, authority } = input;
  const hostingProvider = privacy.hosting.operator === 'rented' || privacy.hosting.operator === 'provider';
  const hostingNamed = hostingProvider && !!privacy.hosting.provider?.name?.trim() && !!privacy.hosting.provider?.address?.trim();
  const idpProvider = privacy.identityServer.operator === 'provider';

  return {
    imprint: {
      ...(imprint as unknown as TemplateContext),
      representativesList: personList(imprint.representatives),
      hasAddress: hasAnyAddressPart(imprint.address),
      clubContactLines: imprint.department ? null : contactLines(imprint.email, imprint.phone),
      department: imprint.department
        ? {
            ...(imprint.department as unknown as TemplateContext),
            contactsList: personList(imprint.department.contacts),
            contactLines: contactLines(imprint.department.email, imprint.department.phone),
          }
        : null,
    },
    privacy: {
      ...(privacy as unknown as TemplateContext),
      hosting: {
        ...(privacy.hosting as unknown as TemplateContext),
        provider: privacy.hosting.provider ?? { name: null, address: null },
        isProvider: hostingProvider,
        isRented: privacy.hosting.operator === 'rented',
        isNamed: hostingNamed,
        countryName: countryName(privacy.hosting.serverCountry),
      },
      identityServer: {
        ...(privacy.identityServer as unknown as TemplateContext),
        provider: privacy.identityServer.provider ?? { name: null, address: null },
        isProvider: idpProvider,
        countryName: countryName(privacy.identityServer.serverCountry),
      },
      anyProvider: hostingProvider || idpProvider,
      additionalText: privacy.additionalText?.trim() ? escapeMarkdownBlock(privacy.additionalText) : null,
    },
    authority: authority
      ? { name: authority.name, address: authority.address, website: link(authority.website) }
      : { name: null, address: null, website: null },
    members: {
      customFieldsList: memberFieldList(input.members.fields),
      onlineApplication: input.members.applicationConfirmDays !== null,
      applicationConfirmDays: input.members.applicationConfirmDays,
      mailing: input.members.mailing,
    },
    accounting: { claimIbanDays: input.accounting?.claimIbanDays ?? null, receiptYears: RECEIPT_RETENTION_YEARS },
    session: { idleDays: input.session.idleDays, maxDays: input.session.maxDays },
    module: Object.fromEntries(LEGAL_MODULES.map((m) => [m.key, input.activeModules.includes(m.key)])),
    meta: { asOf: germanDate(input.asOf), templateVersion: input.templateVersion },
  };
}
