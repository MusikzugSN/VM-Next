import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import { formatEuro, type DataExportQuery } from '@vm-web/shared';
import { displayValue } from '../common/custom-fields';
import { ProblemException } from '../common/problem-details/problem.exception';
import { MemberFieldsRepository } from '../member-settings/member-fields.repository';
import { StatuteService } from '../member-settings/statute.service';
import type { DocumentBlock } from '../members-core/documents/document.service';
import { DocumentService } from '../members-core/documents/document.service';
import { MemberScopeService } from '../members-core/member-scope.service';
import { DataExportRepository } from './data-export.repository';
import { MemberConsentsService } from './member-consents.service';
import { PRIVACY_EXPORT_TEXTS } from './privacy-export-texts';

const t = PRIVACY_EXPORT_TEXTS.dataExport;
const MASTER_FIELDS = ['memberNumber', 'firstName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city', 'entryDate'] as const;

interface ExportOptions {
  criminalRecord: boolean;
  iban: boolean;
}

@Injectable()
export class DataExportService {
  constructor(
    @Inject(DataExportRepository) private readonly repo: DataExportRepository,
    @Inject(MemberConsentsService) private readonly consents: MemberConsentsService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(MemberFieldsRepository) private readonly fields: MemberFieldsRepository,
  ) {}

  async raw(memberId: string) {
    return this.repo.collect(memberId);
  }

  async data(memberId: string, options: ExportOptions) {
    const raw = await this.repo.collect(memberId);
    if (!raw) throw ProblemException.notFound();
    const content = await this.statute.at(this.scope.today());
    const consents = await this.consents.items(memberId, { includeArchived: true });
    const m = raw.member;
    const [definitions, values] = await Promise.all([this.fields.definitions(), this.fields.valuesOf([memberId])]);
    const own = values.get(memberId) ?? {};
    return {
      createdOn: this.scope.today(),
      member: Object.fromEntries([...MASTER_FIELDS.map((f) => [f, m[f]]), ['iban', options.iban ? m.iban : m.iban && t.ibanHidden], ['trainingProofUntil', m.trainingProofUntil]]),
      customFields: definitions.filter((d) => own[d.id] !== undefined).map((d) => ({ name: d.name, value: d.type === 'boolean' ? t.booleans[String(own[d.id]) as 'true' | 'false'] : displayValue(d, own[d.id]), purpose: d.purpose })),
      statuses: raw.statuses.map((s) => ({ status: content.statuses.find((x) => x.key === s.statusKey)?.name ?? s.statusKey, validFrom: s.validFrom, validTo: s.validTo })),
      ensembles: raw.assignments,
      memberships: raw.memberships.map((x) => ({ model: content.models.find((mm) => mm.key === x.modelKey)?.name ?? x.modelKey, validFrom: x.modelFrom > x.from ? x.modelFrom : x.from, validTo: x.modelTo ?? x.to })),
      guardians: raw.relations.map((r) => ({ name: `${r.mFirst ?? r.firstName ?? ''} ${r.mLast ?? r.lastName ?? ''}`.trim(), phone: r.phone, email: r.email, address: [r.street, [r.postalCode, r.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null })),
      emergencyContacts: raw.emergency.map((e) => ({ name: e.name, phone: e.phone, relation: e.relation })),
      qualifications: raw.qualifications.map((q) => ({ name: q.name, acquiredOn: q.acquiredOn, validUntil: q.validUntil })),
      criminalRecord: options.criminalRecord ? raw.criminal.map((c) => ({ inspectedOn: c.inspectedOn, inspectedBy: c.inspectedBy, issuedOn: c.issuedOn, resubmitOn: c.resubmitOn })) : undefined,
      offices: raw.offices.map((o) => ({ name: o.name, validFrom: o.validFrom, validTo: o.validTo })),
      honors: raw.honors.map((h) => ({ name: h.name, awardedOn: h.awardedOn, occasion: h.occasion })),
      consents: consents.flatMap((c) => c.history.map((h) => ({ type: c.type.name, decision: h.decision, decidedOn: h.decidedOn, form: h.form, grantedBy: h.grantedBy }))),
      changeRequests: raw.requests.map((r) => ({ createdAt: r.createdAt.toISOString(), changes: r.changes, state: r.state })),
      account: raw.account ? { name: raw.account.name, email: raw.account.email, lastLoginAt: raw.account.lastLoginAt?.toISOString() ?? null } : null,
      claims: raw.claims.map((claim) => ({ ...claim, iban: options.iban ? claim.iban : claim.iban && t.ibanHidden, submittedAt: claim.submittedAt.toISOString() })),
    };
  }

  async file(memberId: string, query: DataExportQuery, options: ExportOptions): Promise<StreamableFile> {
    const data = await this.data(memberId, options);
    const number = String(data.member['memberNumber'] ?? memberId);
    if (query.format === 'json') {
      return new StreamableFile(Buffer.from(JSON.stringify(data, null, 2), 'utf8'), { type: 'application/json', disposition: `attachment; filename="${t.file(number, 'json')}"` });
    }
    const name = `${data.member['firstName']} ${data.member['lastName']}`;
    const pdf = await this.documents.pdf({ title: t.title(name), subtitle: t.subtitle, createdOn: data.createdOn, blocks: this.blocks(data) });
    return new StreamableFile(Buffer.from(pdf), { type: 'application/pdf', disposition: `attachment; filename="${t.file(number, 'pdf')}"` });
  }

  private blocks(data: Awaited<ReturnType<DataExportService['data']>>): DocumentBlock[] {
    const s = t.sections;
    const c = t.columns;
    const cell = (v: unknown) => (v === null || v === undefined || v === '' ? '–' : String(v));
    const section = (title: string, columns: readonly string[], rows: unknown[][]): DocumentBlock[] => [
      { kind: 'heading', text: title },
      rows.length ? { kind: 'table', columns, rows: rows.map((r) => r.map(cell)) } : { kind: 'paragraph', text: t.empty },
    ];
    return [
      ...section(s.master, c.field, [...MASTER_FIELDS.map((f) => [t.fields[f], data.member[f]]), [t.fields.iban, data.member['iban']], [t.fields.trainingProof, data.member['trainingProofUntil']]]),
      ...section(s.customFields, c.customField, data.customFields.map((x) => [x.name, x.value, x.purpose])),
      ...section(s.status, c.period, data.statuses.map((x) => [x.status, x.validFrom, x.validTo])),
      ...section(s.ensembles, c.period, data.ensembles.map((x) => [x.name, x.validFrom, x.validTo])),
      ...section(s.membership, c.period, data.memberships.map((x) => [x.model, x.validFrom, x.validTo])),
      ...section(s.guardians, c.contact, data.guardians.map((x) => [x.name, x.phone, [x.email, x.address].filter(Boolean).join(' · ')])),
      ...section(s.emergency, c.contact, data.emergencyContacts.map((x) => [x.name, x.phone, x.relation])),
      ...section(s.qualifications, c.qualification, data.qualifications.map((x) => [x.name, x.acquiredOn, x.validUntil])),
      ...(data.criminalRecord ? section(s.criminalRecord, c.criminal, data.criminalRecord.map((x) => [x.inspectedOn, x.inspectedBy, x.issuedOn, x.resubmitOn])) : []),
      ...section(s.offices, c.period, data.offices.map((x) => [x.name, x.validFrom, x.validTo])),
      ...section(s.honors, c.honor, data.honors.map((x) => [x.name, x.awardedOn, x.occasion])),
      ...section(s.consents, c.consent, data.consents.map((x) => [x.type, t.decisions[x.decision], x.decidedOn, x.form])),
      ...section(s.changeRequests, c.change, data.changeRequests.map((x) => [x.createdAt.slice(0, 10), Object.keys(x.changes).join(', '), x.state])),
      ...section(s.account, c.field, data.account ? [[t.account.name, data.account.name], [t.account.email, data.account.email], [t.account.lastLogin, data.account.lastLoginAt]] : []),
      ...section(s.claims, c.claim, data.claims.map((x) => [x.submittedAt.slice(0, 10), x.title, x.ensemble, formatEuro(x.amountCents), [t.claimStatus[x.status], x.rejectReason].filter(Boolean).join(': '), x.iban, x.certificates.filter((certificate) => certificate.valid).map((certificate) => certificate.issuedOn).join(', ')])),
      ...(data.claims.length ? section(s.claimItems, c.claimItem, data.claims.flatMap((x) => x.items.map((item) => [x.title, item.spentOn, item.text, item.km, item.missingReason, formatEuro(item.amountCents)]))) : []),
    ];
  }
}
