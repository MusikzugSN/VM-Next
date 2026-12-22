import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import {
  addDays,
  DEADLINE_WINDOW_DAYS,
  EXITED_STATUS_KEY,
  latestPerType,
  qualificationStateOn,
  REPORT_GENDERS,
  REPORT_GROUP_OF,
  REPORT_KEYS,
  type AgeStructureResponse,
  type AssociationStatsResponse,
  type BirthdaysResponse,
  type DataQualityReportResponse,
  type DevelopmentResponse,
  type GenderCounts,
  type QualificationsReportResponse,
  type ReportCatalogResponse,
  type ReportExportQuery,
  type ReportKey,
  type VotingListResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ChecksService } from '../checks/checks.service';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentGate } from '../members-core/consents/consent-gate.service';
import { DocumentService, type DocumentBlock } from '../members-core/documents/document.service';
import { germanDate } from '../members-core/documents/text-layout';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ageStructure, associationStats, development, inStock, roundEvents, votingList } from './report-engine';
import { REPORT_TEXTS as T } from './report-texts';
import { ReportsRepository } from './reports.repository';

interface ReportTable {
  heading: string | null;
  columns: readonly string[];
  rows: readonly (readonly (string | number)[])[];
  widths?: readonly number[];
}

interface ReportDocument {
  title: string;
  subtitle: string;
  file: string;
  notes: readonly string[];
  tables: readonly ReportTable[];
  subjects: readonly string[];
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const genderHeads = () => REPORT_GENDERS.map((g) => T.genders[g]);
const genderCells = (c: GenderCounts) => REPORT_GENDERS.map((g) => c[g]);

@Injectable()
export class ReportsService {
  constructor(
    @Inject(ReportsRepository) private readonly repo: ReportsRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(ConsentGate) private readonly consents: ConsentGate,
    @Inject(ChecksService) private readonly checks: ChecksService,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  catalog(access: AccessContext): ReportCatalogResponse {
    this.assertReports(access);
    return { items: REPORT_KEYS.map((key) => ({ key, group: REPORT_GROUP_OF[key] })), complete: this.complete(access), canHonors: access.anyEnsemble.has('member.read') };
  }

  async associationStats(access: AccessContext, date: string): Promise<AssociationStatsResponse> {
    this.assertReports(access);
    return { complete: this.complete(access), date, ...associationStats(await this.members(access), date, await this.statute.at(date), EXITED_STATUS_KEY) };
  }

  async development(access: AccessContext, year: number): Promise<DevelopmentResponse> {
    this.assertReports(access);
    return { complete: this.complete(access), ...development(await this.members(access), year, await this.statute.at(`${year}-12-31`), EXITED_STATUS_KEY) };
  }

  async ageStructure(access: AccessContext, date: string): Promise<AgeStructureResponse> {
    this.assertReports(access);
    return { complete: this.complete(access), date, ...ageStructure(await this.members(access), date, EXITED_STATUS_KEY) };
  }

  async birthdays(access: AccessContext, year: number): Promise<BirthdaysResponse> {
    this.assertReports(access);
    const events = roundEvents(await this.members(access), year, EXITED_STATUS_KEY);
    const allowed = await this.consents.allowed([...new Set(events.map((e) => e.member.id))], 'birthday-list');
    const shown = events.filter((e) => allowed.has(e.member.id));
    return {
      complete: this.complete(access),
      year,
      items: shown.map((e) => ({ member: { id: e.member.id, name: `${e.member.firstName} ${e.member.lastName}` }, kind: e.kind, on: e.on, years: e.years })),
      withoutConsent: new Set(events.filter((e) => !allowed.has(e.member.id)).map((e) => e.member.id)).size,
    };
  }

  async votingList(access: AccessContext, date: string): Promise<VotingListResponse> {
    this.assertReports(access);
    return { complete: this.complete(access), date, ...votingList(await this.members(access), date, await this.statute.at(date), EXITED_STATUS_KEY) };
  }

  async qualifications(access: AccessContext, date: string): Promise<QualificationsReportResponse> {
    this.assertReports(access);
    const visible = this.visible(access);
    const current = new Set((await this.members(access)).filter((m) => inStock(m, date, EXITED_STATUS_KEY)).map((m) => m.id));
    const rows = latestPerType((await this.repo.qualifications(visible)).filter((r) => current.has(r.memberId)), (r) => `${r.memberId}.${r.typeId}`);
    const criminal = access.has('member.criminal-record-read') ? (await this.repo.criminalRecords(visible)).filter((r) => current.has(r.memberId)) : null;
    return {
      complete: this.complete(access),
      date,
      items: rows
        .map((r) => ({ member: { id: r.memberId, name: `${r.firstName} ${r.lastName}` }, qualification: r.typeName, acquiredOn: r.acquiredOn, validUntil: r.validUntil, state: qualificationStateOn(r.validUntil, r.reminderMonths, date) }))
        .sort((a, b) => a.member.name.localeCompare(b.member.name, 'de') || a.qualification.localeCompare(b.qualification, 'de')),
      criminalRecords:
        criminal?.map((r) => ({
          member: { id: r.memberId, name: `${r.firstName} ${r.lastName}` },
          inspectedOn: r.inspectedOn,
          resubmitOn: r.resubmitOn,
          state: r.resubmitOn < date ? ('expired' as const) : r.resubmitOn <= addDays(date, DEADLINE_WINDOW_DAYS) ? ('expiring' as const) : ('valid' as const),
        })) ?? null,
    };
  }

  async dataQuality(access: AccessContext): Promise<DataQualityReportResponse> {
    this.assertReports(access);
    const visible = this.visible(access);
    const [quality, deadlines] = await Promise.all([this.checks.qualityItems(visible), this.checks.deadlineItems(access, visible)]);
    return { complete: this.complete(access), quality, expired: deadlines.filter((d) => d.state === 'expired') };
  }

  async export(access: AccessContext, report: ReportKey, query: ReportExportQuery): Promise<StreamableFile> {
    const doc = await this.document(access, report, query);
    this.audit.subjects(doc.subjects);
    if (query.format === 'xlsx') {
      const buffer = await this.documents.xlsx(
        doc.tables.map((t, i) => ({ name: t.heading ?? (i === 0 ? doc.title : `${doc.title} ${i + 1}`), columns: t.columns.map((header) => ({ header, width: Math.max(12, header.length + 4) })), rows: t.rows })),
      );
      return new StreamableFile(buffer, { type: XLSX_TYPE, disposition: `attachment; filename="${doc.file}.xlsx"` });
    }
    const blocks: DocumentBlock[] = [
      ...doc.notes.map((text) => ({ kind: 'paragraph' as const, text })),
      ...doc.tables.flatMap((t) => [
        ...(t.heading ? [{ kind: 'heading' as const, text: t.heading }] : []),
        { kind: 'table' as const, columns: t.columns, rows: t.rows.map((r) => r.map(String)), widths: t.widths },
      ]),
    ];
    const pdf = await this.documents.pdf({ title: doc.title, subtitle: doc.subtitle, createdOn: this.scope.today(), blocks });
    return new StreamableFile(Buffer.from(pdf), { type: 'application/pdf', disposition: `attachment; filename="${doc.file}.pdf"` });
  }

  private async document(access: AccessContext, report: ReportKey, query: ReportExportQuery): Promise<ReportDocument> {
    const today = this.scope.today();
    const date = query.date ?? today;
    const year = query.year ?? Number(today.slice(0, 4));
    const notes = (complete: boolean) => (complete ? [] : [T.incomplete]);
    switch (report) {
      case 'association-stats': {
        const r = await this.associationStats(access, date);
        const row = (label: string, g: { active: GenderCounts; passive: GenderCounts; total: number }) => [label, ...genderCells(g.active), ...genderCells(g.passive), g.total];
        const rows = [...r.groups.map((g) => row(T.ageLabel(g.group), g)), ...(r.withoutBirthDate.total ? [row(T.withoutBirthDate, r.withoutBirthDate)] : []), row(T.total, r.totals)];
        const columns = [T.association.group, ...genderHeads().map((g) => `${T.association.active} ${g}`), ...genderHeads().map((g) => `${T.association.passive} ${g}`), T.total];
        return { title: T.association.title, subtitle: T.association.subtitle(date), file: T.association.file(date), notes: notes(r.complete), tables: [{ heading: null, columns, rows, widths: [2, 1, 1, 1, 1, 1, 1, 1, 1, 1] }], subjects: [] };
      }
      case 'development': {
        const r = await this.development(access, year);
        const d = T.development;
        const figures = [
          [d.rows.start, r.startCount],
          [d.rows.entries, r.entries],
          ...(r.withoutEntryDate ? [[d.rows.withoutEntryDate, r.withoutEntryDate]] : []),
          [d.rows.exits, r.exits],
          [d.rows.deaths, r.deaths],
          [d.rows.end, r.endCount],
          [d.rows.net, r.net],
        ];
        return {
          title: d.title(year),
          subtitle: d.subtitle(year),
          file: d.file(year),
          notes: notes(r.complete),
          tables: [
            { heading: null, columns: [d.figure, d.count], rows: figures, widths: [3, 1] },
            { heading: d.reasons, columns: [d.reason, d.count], rows: r.exitReasons.map((x) => [x.name ?? x.key ?? d.noReason, x.count]), widths: [3, 1] },
          ],
          subjects: [],
        };
      }
      case 'age-structure': {
        const r = await this.ageStructure(access, date);
        const a = T.ageStructure;
        const rows = [...r.groups.map((g) => [T.ageLabel(g.group), ...genderCells(g.counts), g.total]), ...(r.withoutBirthDate ? [[T.withoutBirthDate, '', '', '', '', r.withoutBirthDate]] : [])];
        const summary = a.summary(r.averageAge, r.youngest, r.oldest);
        return { title: a.title, subtitle: a.subtitle(date), file: a.file(date), notes: [...notes(r.complete), ...(summary ? [summary] : [])], tables: [{ heading: null, columns: [a.group, ...genderHeads(), T.total], rows, widths: [2, 1, 1, 1, 1, 1] }], subjects: [] };
      }
      case 'birthdays-anniversaries': {
        const r = await this.birthdays(access, year);
        const b = T.birthdays;
        return {
          title: b.title(year),
          subtitle: b.subtitle,
          file: b.file(year),
          notes: notes(r.complete),
          tables: [{ heading: null, columns: b.columns, rows: r.items.map((i) => [germanDate(i.on), i.member.name, b.kinds[i.kind](i.years)]), widths: [1, 3, 2] }],
          subjects: r.items.map((i) => i.member.id),
        };
      }
      case 'voting-list': {
        const r = await this.votingList(access, date);
        const v = T.voting;
        return {
          title: v.title,
          subtitle: v.subtitle(date, r.minAge, r.items.length),
          file: v.file(date),
          notes: [...notes(r.complete), ...(r.notListed.length ? [`${v.notListedHeading}: ${r.notListed.map((n) => `${n.count} ${v.notListed[n.reason]}`).join(' · ')}`] : [])],
          tables: [{ heading: null, columns: v.columns, rows: r.items.map((i, n) => [n + 1, i.member.name, i.status, i.birthDate ? germanDate(i.birthDate) : '', '', '']), widths: [0.6, 3, 1.4, 1.4, 1.2, 2.6] }],
          subjects: r.items.map((i) => i.member.id),
        };
      }
      case 'qualifications': {
        const r = await this.qualifications(access, date);
        const q = T.qualifications;
        const tables: ReportTable[] = [
          { heading: null, columns: q.columns, rows: r.items.map((i) => [i.member.name, i.qualification, germanDate(i.acquiredOn), i.validUntil ? germanDate(i.validUntil) : '', T.states[i.state]]), widths: [3, 3, 1.5, 1.5, 1.5] },
          ...(r.criminalRecords ? [{ heading: q.criminalHeading, columns: q.criminalColumns, rows: r.criminalRecords.map((c) => [c.member.name, germanDate(c.inspectedOn), germanDate(c.resubmitOn), T.states[c.state]]) }] : []),
        ];
        return { title: q.title, subtitle: q.subtitle(date), file: q.file(date), notes: notes(r.complete), tables, subjects: [...r.items.map((i) => i.member.id), ...(r.criminalRecords ?? []).map((c) => c.member.id)] };
      }
      case 'data-quality': {
        const r = await this.dataQuality(access);
        const q = T.dataQuality;
        const issue = (i: DataQualityReportResponse['quality'][number]) => (i.fields.length ? `${q.kinds[i.kind]}: ${i.fields.map((f) => q.fields[f]).join(', ')}` : q.kinds[i.kind]);
        return {
          title: q.title,
          subtitle: q.subtitle(today),
          file: q.file(today),
          notes: notes(r.complete),
          tables: [
            { heading: null, columns: q.columns, rows: r.quality.map((i) => [i.member.name, issue(i)]), widths: [2, 3] },
            { heading: q.expiredHeading, columns: q.expiredColumns, rows: r.expired.map((e) => [e.member.name, e.label ?? q.deadlines[e.kind], germanDate(e.dueOn)]), widths: [2, 2, 1] },
          ],
          subjects: [...new Set([...r.quality.map((i) => i.member.id), ...r.expired.map((e) => e.member.id)])],
        };
      }
    }
  }

  private visible(access: AccessContext) {
    return this.scope.condition(access, 'member.reports', members.id, 'member.read');
  }

  private members(access: AccessContext) {
    return this.repo.members(this.visible(access));
  }

  private complete(access: AccessContext): boolean {
    return access.hasEverywhere('member.reports') && access.hasEverywhere('member.read');
  }

  private assertReports(access: AccessContext): void {
    if (!access.anyEnsemble.has('member.reports')) throw ProblemException.forbidden();
  }
}
