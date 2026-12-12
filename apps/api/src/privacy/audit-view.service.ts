import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import { addDays, type AuditEntry, type AuditFilterOptionsResponse, type AuditListResponse, type AuditQuery } from '@vm-web/shared';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { startOfDayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { RetentionService } from '../member-settings/retention.service';
import { DocumentService } from '../members-core/documents/document.service';
import { AuditViewRepository, type AuditFilter } from './audit-view.repository';
import { PRIVACY_EXPORT_TEXTS } from './privacy-export-texts';

const EXPORT_LIMIT = 20_000;
type Row = Awaited<ReturnType<AuditViewRepository['entries']>>[number];

function view(row: Row): AuditEntry {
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
  };
}

@Injectable()
export class AuditViewService {
  constructor(
    @Inject(AuditViewRepository) private readonly repo: AuditViewRepository,
    @Inject(RetentionService) private readonly retention: RetentionService,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async entries(query: AuditQuery, memberId?: string): Promise<AuditListResponse> {
    const rows = await this.repo.entries(this.filter(query, memberId), decodeCursor(query.cursor, 2), query.limit);
    return toPage(rows, query.limit, (r) => [r.entry.at.toISOString(), r.entry.id], view);
  }

  async filterOptions(): Promise<AuditFilterOptionsResponse> {
    return { users: await this.repo.users(), retentionMonths: (await this.retention.get()).auditMonths };
  }

  async export(query: AuditQuery): Promise<StreamableFile> {
    const rows = (await this.repo.entries(this.filter(query), undefined, EXPORT_LIMIT)).slice(0, EXPORT_LIMIT).map(view);
    const t = PRIVACY_EXPORT_TEXTS.audit;
    const buffer = await this.documents.xlsx([
      {
        name: t.sheet,
        columns: t.columns.map((header) => ({ header, width: 22 })),
        rows: rows.map((e) => [e.at, e.user.name, t.kinds[e.kind], e.member?.name ?? e.member?.id ?? '', e.block, e.field, e.oldValue, e.newValue]),
      },
    ]);
    return new StreamableFile(buffer, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${t.file}"` });
  }

  private filter(query: AuditQuery, memberId?: string): AuditFilter {
    return {
      memberId: memberId ?? query.memberId,
      userId: query.userId,
      kind: query.kind,
      from: query.from ? startOfDayIn(query.from, this.config.get('APP_TIMEZONE')) : undefined,
      toExclusive: query.to ? startOfDayIn(addDays(query.to, 1), this.config.get('APP_TIMEZONE')) : undefined,
    };
  }
}
