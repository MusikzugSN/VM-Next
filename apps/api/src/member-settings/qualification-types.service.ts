import { Inject, Injectable } from '@nestjs/common';
import type { QualificationTypesResponse, SaveQualificationTypeBody } from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { DEFAULT_QUALIFICATION_TYPES } from './qualification-defaults';
import { QualificationTypesRepository, type QualificationTypeRow } from './qualification-types.repository';

export const QUALIFICATION_TYPES_AUDIT_BLOCK = 'qualification-types';

function auditView(row: Pick<QualificationTypeRow, 'name' | 'category' | 'expires' | 'validityMonths' | 'reminderMonths'>) {
  return { name: row.name, category: row.category, expires: row.expires, validityMonths: row.validityMonths, reminderMonths: row.reminderMonths };
}

@Injectable()
export class QualificationTypesService {
  constructor(
    @Inject(QualificationTypesRepository) private readonly repo: QualificationTypesRepository,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async list(): Promise<QualificationTypesResponse> {
    const rows = await this.repo.list();
    return {
      items: rows.map(({ type, memberCount }) => ({
        id: type.id,
        name: type.name,
        category: type.category,
        expires: type.expires,
        validityMonths: type.validityMonths,
        reminderMonths: type.reminderMonths,
        archived: type.archivedAt !== null,
        memberCount: Number(memberCount),
      })),
    };
  }

  async save(body: SaveQualificationTypeBody): Promise<QualificationTypesResponse> {
    const { id, ...fields } = body;
    const normalized = { ...fields, validityMonths: fields.expires ? fields.validityMonths : null, reminderMonths: fields.expires ? fields.reminderMonths : null };
    if (id === null) {
      await this.repo.create(normalized);
      this.audit.diff(null, auditView(normalized), { prefix: normalized.name });
    } else {
      const before = await this.repo.update(id, normalized);
      if (before === 'not-found') throw ProblemException.notFound();
      this.audit.diff(auditView(before), auditView(normalized), { prefix: before.name });
    }
    return this.list();
  }

  async archive(id: string): Promise<QualificationTypesResponse> {
    const before = await this.repo.archive(id);
    if (before === 'not-found') throw ProblemException.notFound();
    if (!before.archivedAt) this.audit.change({ field: `${before.name}.archived`, oldValue: 'false', newValue: 'true' });
    return this.list();
  }

  async applyTemplate(): Promise<QualificationTypesResponse> {
    for (const name of await this.repo.addMissing(DEFAULT_QUALIFICATION_TYPES)) this.audit.change({ field: name, oldValue: null, newValue: 'template' });
    return this.list();
  }
}
