import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import { addDays, describeAudit, type AuditEntry, type AuditFilterOptionsResponse, type AuditLabels, type AuditListResponse, type AuditQuery, type RuleKind } from '@vm-web/shared';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { startOfDayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { QualificationTypesRepository } from '../member-settings/qualification-types.repository';
import { RetentionService } from '../member-settings/retention.service';
import type { RuleRow } from '../member-settings/rules.repository';
import { RulesService } from '../member-settings/rules.service';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { DocumentService } from '../members-core/documents/document.service';
import { AUDIT_EXPORT_TEXTS } from './audit-export-texts';
import { AuditViewRepository, type AuditFilter } from './audit-view.repository';
import { PRIVACY_EXPORT_TEXTS } from './privacy-export-texts';

const EXPORT_LIMIT = 20_000;
type Row = Awaited<ReturnType<AuditViewRepository['entries']>>[number];

function view(row: Row, reads: AuditEntry['reads'] = null): AuditEntry {
  const e = row.entry;
  return {
    id: e.id,
    at: e.at.toISOString(),
    kind: e.kind as AuditEntry['kind'],
    user: { id: e.userId, name: e.userName },
    member: e.memberId ? { id: e.memberId, name: row.firstName ? `${row.firstName} ${row.lastName}` : null } : null,
    block: e.block,
    field: e.field,
    oldValue: e.oldValue,
    newValue: e.newValue,
    validFrom: row.validFrom && e.field === 'exit.status' ? addDays(row.validFrom, 1) : row.validFrom,
    reads,
  };
}

const nameOf = (data: unknown): string | null => (data && typeof data === 'object' && 'name' in data && typeof data.name === 'string' ? data.name : null);

function namesOf(rows: readonly RuleRow[], kind: RuleKind): Record<string, string> {
  const latestLast = rows.filter((row) => row.kind === kind).sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  return Object.fromEntries(latestLast.map((row) => [row.key, nameOf(row.data) ?? row.key]));
}

@Injectable()
export class AuditViewService {
  constructor(
    @Inject(AuditViewRepository) private readonly repo: AuditViewRepository,
    @Inject(RetentionService) private readonly retention: RetentionService,
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(QualificationTypesRepository) private readonly qualificationTypes: QualificationTypesRepository,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async entries(query: AuditQuery, memberId?: string): Promise<AuditListResponse> {
    const filter = this.filter(query, memberId);
    const [rows, labels] = await Promise.all([this.repo.entries(filter, decodeCursor(query.cursor, 2), query.limit, { groupReads: true }), this.labels()]);
    const page = toPage(rows, query.limit, (r) => [r.entry.at.toISOString(), r.entry.id], (row) => row);
    return { items: await Promise.all(page.items.map(async (row) => view(row, await this.reads(row, filter)))), nextCursor: page.nextCursor, labels };
  }

  async filterOptions(): Promise<AuditFilterOptionsResponse> {
    return { users: await this.repo.users(), retentionMonths: (await this.retention.get()).auditMonths };
  }

  async export(query: AuditQuery): Promise<StreamableFile> {
    const [found, labels] = await Promise.all([this.repo.entries(this.filter(query), undefined, EXPORT_LIMIT, { groupReads: false }), this.labels()]);
    const rows = found.slice(0, EXPORT_LIMIT).map((row) => view(row));
    const t = PRIVACY_EXPORT_TEXTS.audit;
    const time = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'medium', timeZone: this.config.get('APP_TIMEZONE') });
    const buffer = await this.documents.xlsx([
      {
        name: t.sheet,
        columns: t.columns.map((header) => ({ header, width: 22 })),
        rows: rows.map((e) => {
          const d = describeAudit(e, labels, AUDIT_EXPORT_TEXTS);
          return [time.format(new Date(e.at)), e.user.name, t.kinds[e.kind], e.member?.name ?? e.member?.id ?? '', d.block, d.field, d.before, d.after];
        }),
      },
    ]);
    return new StreamableFile(buffer, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${t.file}"` });
  }

  private async reads(row: Row, filter: AuditFilter): Promise<AuditEntry['reads']> {
    if (row.entry.kind !== 'read') return null;
    const blocks = await this.repo.readGroup(row.entry, filter);
    return {
      count: blocks.reduce((sum, b) => sum + b.count, 0),
      blocks: blocks.map((b) => b.block),
      from: blocks[0].from.toISOString(),
      to: row.entry.at.toISOString(),
    };
  }

  private async labels(): Promise<AuditLabels> {
    const [statute, honors, qualifications, consents] = await Promise.all([this.rules.statuteRows(), this.rules.honorRows(), this.qualificationTypes.list(), this.consents.types()]);
    return {
      statuses: namesOf(statute, 'status'),
      exitReasons: namesOf(statute, 'exit-reason'),
      models: namesOf(statute, 'model'),
      honors: namesOf(honors, 'honor-rule'),
      qualifications: Object.fromEntries(qualifications.map(({ type }) => [type.id, type.name])),
      consents: Object.fromEntries(consents.map((type) => [type.id, type.name])),
    };
  }

  private filter(query: AuditQuery, memberId?: string): AuditFilter {
    return {
      memberId: memberId ?? query.memberId,
      userId: query.userId,
      kind: query.kind,
      withoutReads: !query.kind && query.reads === 'exclude',
      from: query.from ? startOfDayIn(query.from, this.config.get('APP_TIMEZONE')) : undefined,
      toExclusive: query.to ? startOfDayIn(addDays(query.to, 1), this.config.get('APP_TIMEZONE')) : undefined,
    };
  }
}
