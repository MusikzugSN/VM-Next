import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateStatuteVersionBody,
  CreatedResponse,
  SaveStatuteVersionBody,
  StatuteContent,
  StatuteVersionDetails,
  StatuteVersionsResponse,
} from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { VersionResolver } from '../members-core/versions';
import { DEFAULT_STATUTE_CONTENT } from './statute-defaults';
import { StatuteRepository, type StatuteVersionRow } from './statute.repository';

export const STATUTE_AUDIT_BLOCK = 'statute';

@Injectable()
export class StatuteService {
  constructor(
    @Inject(StatuteRepository) private readonly repo: StatuteRepository,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async at(date: string): Promise<StatuteContent> {
    return new VersionResolver(await this.repo.list()).atOrEarliest(date)?.content ?? DEFAULT_STATUTE_CONTENT;
  }

  async versions(): Promise<StatuteVersionsResponse> {
    const rows = await this.repo.list();
    const resolver = new VersionResolver(rows);
    const today = this.clock.today();
    return {
      items: [...rows].reverse().map((row) => ({ id: row.id, validFrom: row.validFrom, note: row.note, state: resolver.stateOf(row, today) })),
    };
  }

  async details(versionId: string): Promise<StatuteVersionDetails> {
    const rows = await this.repo.list();
    const row = rows.find((r) => r.id === versionId);
    if (!row) throw ProblemException.notFound();
    const resolver = new VersionResolver(rows);
    const previous = resolver.before(row.validFrom);
    return {
      id: row.id,
      validFrom: row.validFrom,
      note: row.note,
      state: resolver.stateOf(row, this.clock.today()),
      content: row.content,
      previous: previous ? { validFrom: previous.validFrom, content: previous.content } : null,
    };
  }

  async create(body: CreateStatuteVersionBody, userId: string): Promise<CreatedResponse> {
    this.assertFuture(body.validFrom);
    const id = uuidv7();
    const result = await this.repo.create({ id, validFrom: body.validFrom, note: body.note, createdBy: userId }, (existing) =>
      structuredClone(new VersionResolver(existing).atOrEarliest(body.validFrom)?.content ?? DEFAULT_STATUTE_CONTENT),
    );
    if (result === 'date-taken') throw ProblemException.conflict('version-date-taken');
    this.audit.change({ field: 'version', oldValue: null, newValue: body.validFrom });
    return { id };
  }

  async save(versionId: string, body: SaveStatuteVersionBody): Promise<StatuteVersionDetails> {
    this.assertFuture(body.validFrom);
    const result = await this.repo.savePlanned(versionId, this.clock.today(), body);
    if (result.status !== 'saved') throw this.problem(result.status);
    this.audit.diff(this.auditView(result.before), this.auditView(body), { prefix: result.before.validFrom });
    return this.details(versionId);
  }

  async discard(versionId: string): Promise<void> {
    const result = await this.repo.discardPlanned(versionId, this.clock.today());
    if (result.status !== 'discarded') throw this.problem(result.status);
    this.audit.change({ field: 'version', oldValue: result.before.validFrom, newValue: null });
  }

  private auditView(version: Pick<StatuteVersionRow, 'validFrom' | 'note' | 'content'>): Record<string, unknown> {
    return { validFrom: version.validFrom, note: version.note, ...version.content };
  }

  private assertFuture(validFrom: string): void {
    if (validFrom <= this.clock.today()) {
      throw ProblemException.validation([{ path: '/body/validFrom', code: 'too_small' }], 'validFrom must be after today');
    }
  }

  private problem(status: 'not-found' | 'not-planned' | 'date-taken'): ProblemException {
    if (status === 'not-found') return ProblemException.notFound();
    return ProblemException.conflict(status === 'not-planned' ? 'version-not-planned' : 'version-date-taken');
  }
}
