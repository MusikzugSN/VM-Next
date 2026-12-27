import type { AuditEntry, AuditLabels } from './audit.schema';

export const AUDIT_BLOCKS = [
  'account', 'applications', 'archive', 'change-requests', 'check-settings', 'consent-types', 'consents', 'criminal-record', 'data-export', 'emergency-contacts', 'ensembles', 'exit', 'forms', 'header',
  'honors', 'join-settings', 'mailing', 'maintenance', 'master-data', 'member', 'member-fields', 'member-import', 'member-number', 'membership', 'offices', 'qualification-types',
  'qualifications', 'relations', 'reports', 'retention', 'statute', 'status',
] as const;
export type AuditBlock = (typeof AUDIT_BLOCKS)[number];

type ValueKind = 'text' | 'word' | 'status' | 'reason' | 'model' | 'models' | 'consents' | 'membership' | 'reference' | 'month-day' | 'cents' | 'request' | 'import' | 'data' | 'settings';

const FIELDS: Readonly<Record<string, ValueKind>> = {
  firstName: 'text',
  lastName: 'text',
  birthDate: 'text',
  gender: 'word',
  email: 'text',
  phone: 'text',
  mobile: 'text',
  street: 'text',
  postalCode: 'text',
  city: 'text',
  iban: 'text',
  entryDate: 'text',
  memberNumber: 'text',
  status: 'status',
  ensembles: 'data',
  guardians: 'text',
  emergencyContacts: 'data',
  'status.status': 'status',
  'status.validFrom': 'text',
  'exit.status': 'status',
  'exit.exitDate': 'text',
  'exit.noticeDate': 'text',
  'exit.reason': 'reason',
  'exit.deviationReason': 'text',
  'exit.accountLocked': 'word',
  membership: 'membership',
  'membership.until': 'text',
  'membership.model': 'model',
  'membership.modelFrom': 'text',
  'membership.payer': 'reference',
  'membership.limitOverride': 'text',
  'trainingProof.provedOn': 'text',
  'trainingProof.until': 'text',
  'criminalRecord.inspectedOn': 'text',
  'criminalRecord.inspectedBy': 'text',
  'criminalRecord.issuedOn': 'text',
  'criminalRecord.resubmitOn': 'text',
  'account.pending': 'text',
  'account.user': 'reference',
  'account.status': 'word',
  changeRequest: 'request',
  application: 'word',
  form: 'word',
  mail: 'text',
  import: 'import',
  member: 'text',
  'member.reduced': 'text',
  archiveYears: 'text',
  auditMonths: 'text',
  keepOffices: 'word',
  importRollbackDays: 'text',
  yearEndCheckFrom: 'month-day',
  prefix: 'text',
  digits: 'text',
  nextNumber: 'text',
  enabled: 'word',
  fields: 'settings',
  modelKeys: 'models',
  consentTypeIds: 'consents',
  startStatusKey: 'status',
  confirmDays: 'text',
};

const DETAILS: Readonly<Record<string, ValueKind>> = {
  name: 'text',
  validFrom: 'text',
  validTo: 'text',
  acquiredOn: 'text',
  validUntil: 'text',
  type: 'word',
  required: 'word',
  purpose: 'text',
  options: 'text',
  category: 'text',
  expires: 'word',
  validityMonths: 'text',
  reminderMonths: 'text',
  archived: 'word',
  effects: 'settings',
  text: 'text',
  annualFeeCents: 'cents',
  feeIsMinimum: 'word',
  dueOn: 'month-day',
  group: 'settings',
  untilAge: 'text',
  successorKey: 'model',
  countsAsActive: 'word',
  canVote: 'word',
  requiresNotice: 'word',
  amount: 'text',
  unit: 'word',
  until: 'word',
  childUntil: 'text',
  trainingUntil: 'text',
  referenceDate: 'month-day',
  trainingProofMonths: 'text',
  minAge: 'text',
  automaticMembership: 'word',
  reportedFields: 'settings',
  ageGroups: 'settings',
  statuteUrl: 'text',
  feeRulesUrl: 'text',
  kind: 'word',
  awardedBy: 'word',
  consentRequired: 'word',
  reason: 'word',
  combinator: 'word',
  conditions: 'settings',
};

export const AUDIT_SUBJECTS = {
  consent: 'consents',
  ensembles: 'ensembles',
  qualification: 'qualifications',
  office: 'offices',
  honor: 'honors',
  proposal: null,
  model: null,
  status: null,
  'exit-reason': null,
  notice: null,
  'age-limits': null,
  voting: null,
  federation: null,
  links: null,
  'honor-rule': null,
} as const satisfies Record<string, AuditBlock | null>;
type AuditSubject = keyof typeof AUDIT_SUBJECTS;

const PARTS = ['maxAdults', 'maxChildren', 'address', 'instrument', 'relation', 'years', 'offices', 'typeId', 'ruleKey'] as const;

const WORDS = [
  'true', 'false', 'female', 'male', 'diverse', 'granted', 'revoked', 'open', 'active', 'blocked', 'assigned', 'reassigned', 'withdrawn', 'rejected', 'accepted', 'confirmed', 'invalidated', 'template',
  'rolled-back', 'created', 'updated', 'from', 'until-before', 'scheduled', 'approve', 'later', 'agm', 'text', 'number', 'date', 'select', 'multiselect', 'link', 'boolean', 'required', 'optional', 'hidden',
  'photo-list', 'birthday-list', 'federation-transfer', 'email', 'account-access', 'weeks', 'months', 'any-day', 'month-end', 'quarter-end', 'half-year-end', 'year-end', 'name', 'birthDate', 'entryDate',
  'status', 'address', 'instrument', 'mandatory', 'proposal', 'federation', 'club', 'all', 'any', 'active-years', 'member-years', 'office-years', 'qualification', 'age', 'honor',
] as const;

const textKey = (key: string) => key.replace(/[. ]/g, '-');

export const AUDIT_TEXT_KEYS = {
  blocks: AUDIT_BLOCKS,
  fields: [...new Set([...Object.keys(FIELDS), ...Object.keys(DETAILS), ...PARTS])].map(textKey),
  subjects: Object.keys(AUDIT_SUBJECTS),
  words: WORDS,
} as const satisfies Record<string, readonly string[]>;

export interface AuditTexts {
  blocks: Readonly<Record<string, string>>;
  fields: Readonly<Record<string, string>>;
  subjects: Readonly<Record<string, string>>;
  words: Readonly<Record<string, string>>;
  other: string;
}

export interface AuditDescription {
  known: boolean;
  block: string;
  field: string | null;
  before: string | null;
  after: string | null;
}

interface AuditField {
  subject?: AuditSubject;
  name?: string;
  detail?: string;
  kind: ValueKind;
}

const NAMED_BLOCKS: ReadonlySet<string> = new Set(['member-fields', 'qualification-types', 'consent-types']);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function withDetail(rest: string): { name: string; detail: string } | null {
  const dot = rest.lastIndexOf('.');
  const detail = rest.slice(dot + 1);
  return dot > 0 && detail in DETAILS ? { name: rest.slice(0, dot), detail } : null;
}

function fieldOf(block: string, field: string, labels: AuditLabels): AuditField | null {
  if (NAMED_BLOCKS.has(block)) {
    const split = withDetail(field);
    const name = split?.name ?? field;
    return { name: labels.consents[name] ?? name, detail: split?.detail, kind: split ? DETAILS[split.detail] : 'word' };
  }
  if (block === 'statute') return ruleField(field, labels);
  if (field in FIELDS) return { detail: field, kind: FIELDS[field] };

  const dot = field.indexOf('.');
  const prefix = field.slice(0, dot);
  const rest = field.slice(dot + 1);
  if (dot < 1 || !rest) return null;
  if (prefix === 'custom') return { name: rest, kind: 'text' };
  if (prefix === 'consent') return { subject: 'consent', name: labels.consents[rest] ?? rest, kind: 'word' };
  if (prefix === 'ensembles') return { subject: 'ensembles', name: rest, kind: 'request' };
  if (prefix === 'honor') return { subject: 'honor', name: labels.honors[rest] ?? rest, kind: 'text' };
  if (prefix === 'proposal') return proposalField(rest, labels);
  if (prefix === 'qualification' || prefix === 'office') {
    const split = withDetail(rest);
    return split && { subject: prefix, ...split, kind: DETAILS[split.detail] };
  }
  return null;
}

function proposalField(rest: string, labels: AuditLabels): AuditField | null {
  const match = /^(.+)\.(\d{4})(\.reason)?$/.exec(rest);
  if (!match) return null;
  const name = `${labels.honors[match[1]] ?? match[1]} ${match[2]}`;
  return match[3] ? { subject: 'proposal', name, detail: 'reason', kind: 'text' } : { subject: 'proposal', name, kind: 'word' };
}

function ruleField(field: string, labels: AuditLabels): AuditField | null {
  const [subject, key, detail] = field.split('.');
  if (!(subject in AUDIT_SUBJECTS) || !(detail in DETAILS)) return null;
  const names: Partial<Record<string, Readonly<Record<string, string>>>> = { model: labels.models, status: labels.statuses, 'exit-reason': labels.exitReasons, 'honor-rule': labels.honors };
  const named = names[subject];
  return { subject: subject as AuditSubject, name: named ? (named[key] ?? key) : undefined, detail, kind: DETAILS[detail] };
}

const germanDates = (text: string) => text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3.$2.$1');

function parsed(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

class ValueText {
  constructor(
    private readonly labels: AuditLabels,
    private readonly texts: AuditTexts,
  ) {}

  of(value: string | null, kind: ValueKind): string | null {
    if (value === null || value === '') return null;
    switch (kind) {
      case 'word':
        return this.word(value);
      case 'status':
        return this.labels.statuses[value] ?? value;
      case 'reason':
        return this.labels.exitReasons[value] ?? value;
      case 'model':
        return this.labels.models[value] ?? value;
      case 'membership':
        return UUID.test(value) ? this.word('assigned') : (this.labels.models[value] ?? value);
      case 'models':
        return this.list(value, (key) => this.labels.models[key] ?? key);
      case 'consents':
        return this.list(value, (id) => this.labels.consents[id] ?? id);
      case 'reference':
        return this.word('assigned');
      case 'month-day':
        return value.replace(/^(\d{2})-(\d{2})$/, '$2.$1.');
      case 'cents':
        return `${(Number(value) / 100).toFixed(2).replace('.', ',')} €`;
      case 'request':
        return this.request(value);
      case 'import':
        return this.importRun(value);
      case 'data':
        return this.flat(parsed(value), (text) => text);
      case 'settings':
        return this.flat(parsed(value), (text) => this.labels.honors[text] ?? this.labels.qualifications[text] ?? this.word(text));
      case 'text':
        return germanDates(value);
    }
  }

  private word(value: string): string {
    return this.texts.words[textKey(value)] ?? germanDates(value);
  }

  private list(value: string, label: (key: string) => string): string | null {
    const keys = parsed(value);
    return Array.isArray(keys) ? keys.map((key) => label(String(key))).join(', ') || null : value;
  }

  private request(value: string): string {
    const dated = /^(.+) (\d{4}-\d{2}-\d{2})$/.exec(value);
    if (dated) return `${this.word(dated[1])} ${germanDates(dated[2])}`;
    const fields = value.split(', ');
    return fields.every((field) => field in FIELDS) ? fields.map((field) => this.texts.fields[textKey(field)]).join(', ') : this.word(value);
  }

  private importRun(value: string): string {
    const run = /^([\s\S]*): (\d+) created, (\d+) updated$/.exec(value);
    return run ? `${run[1]}: ${run[2]} ${this.word('created')}, ${run[3]} ${this.word('updated')}` : this.word(value);
  }

  private flat(value: unknown, scalar: (text: string) => string): string | null {
    if (value === null || value === undefined) return null;
    if (Array.isArray(value)) return this.joined(value.map((item) => this.flat(item, scalar)), value.some((item) => typeof item === 'object') ? '; ' : ', ');
    if (typeof value !== 'object') return germanDates(scalar(String(value)));
    return this.joined(
      Object.entries(value).map(([key, part]) => {
        const text = this.flat(part, scalar);
        return text && `${this.texts.fields[textKey(key)] ?? key}: ${text}`;
      }),
      ', ',
    );
  }

  private joined(parts: readonly (string | null)[], separator: string): string | null {
    return parts.filter(Boolean).join(separator) || null;
  }
}

export function auditBlockText(block: string, texts: AuditTexts): string {
  return texts.blocks[block] ?? `${texts.other} (${block})`;
}

export function describeAudit(entry: Pick<AuditEntry, 'block' | 'field' | 'oldValue' | 'newValue'>, labels: AuditLabels, texts: AuditTexts): AuditDescription {
  const block = auditBlockText(entry.block, texts);
  const knownBlock = entry.block in texts.blocks;
  if (!entry.field) return { known: knownBlock, block, field: null, before: null, after: null };

  const field = fieldOf(entry.block, entry.field, labels);
  if (!field) return { known: false, block, field: `${texts.other} (${entry.field})`, before: entry.oldValue, after: entry.newValue };

  const subject = field.subject && AUDIT_SUBJECTS[field.subject] !== entry.block ? texts.subjects[field.subject] : null;
  const detail = field.detail ? texts.fields[textKey(field.detail)] : null;
  const values = new ValueText(labels, texts);
  const before = values.of(entry.oldValue, field.kind);
  const after = values.of(entry.newValue, field.kind);
  const replaced = before !== null && before === after;
  return {
    known: knownBlock,
    block,
    field: [[subject, field.name].filter(Boolean).join(' '), detail].filter(Boolean).join(' · '),
    before: replaced ? null : before,
    after: replaced ? texts.words['reassigned'] : after,
  };
}
