import { Inject, Injectable } from '@nestjs/common';
import {
  CHANGE_FIELDS,
  type ChangeField,
  type ChangeRequest,
  type ChangeRequestList,
  type ChangeValues,
  type CreateChangeRequestBody,
  type RequestsInboxQuery,
  type RequestsInboxResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { ChangeRequestsRepository, currentValues, type ChangeRequestRow } from './change-requests.repository';
import { PrivacyRepository } from './privacy.repository';
import { VisibilityRepository } from './visibility.repository';

type Row = { request: ChangeRequestRow; firstName: string; lastName: string };

function text(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

export function changeItems(changes: ChangeValues, previous: ChangeValues): ChangeRequest['changes'] {
  return CHANGE_FIELDS.filter((f) => f in changes).map((field) => ({ field, before: text(previous[field]), after: text(changes[field]) }));
}

@Injectable()
export class ChangeRequestsService {
  constructor(
    @Inject(ChangeRequestsRepository) private readonly repo: ChangeRequestsRepository,
    @Inject(PrivacyRepository) private readonly privacy: PrivacyRepository,
    @Inject(VisibilityRepository) private readonly visibility: VisibilityRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  view(row: Row, canWrite: boolean): ChangeRequest {
    const r = row.request;
    return {
      id: r.id,
      member: { id: r.memberId, name: `${row.firstName} ${row.lastName}` },
      changes: changeItems(r.changes, r.previous),
      validFrom: r.validFrom,
      message: r.message,
      state: r.state as ChangeRequest['state'],
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
      decidedBy: r.decidedByName,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      canWrite,
    };
  }

  async create(memberId: string, userId: string, body: CreateChangeRequestBody): Promise<void> {
    const member = await this.privacy.member(memberId);
    if (!member) throw ProblemException.notFound();
    const previous = currentValues(member, Object.keys(body.changes));
    const changes = Object.fromEntries(Object.entries(body.changes).filter(([field, value]) => (previous[field as ChangeField] ?? null) !== (value ?? null))) as ChangeValues;
    if (Object.keys(changes).length === 0) throw ProblemException.validation([{ path: '/body/changes', code: 'too_small' }], 'Nothing changes');
    if (body.validFrom < this.scope.today()) throw ProblemException.validation([{ path: '/body/validFrom', code: 'too_small' }]);
    await this.repo.create({ memberId, changes, previous: currentValues(member, Object.keys(changes)), validFrom: body.validFrom, message: body.message, createdBy: userId });
    this.audit.change({ field: 'changeRequest', oldValue: null, newValue: Object.keys(changes).join(', '), memberId });
  }

  async forMemberOf(access: AccessContext, memberId: string): Promise<ChangeRequestList> {
    return this.forMember(memberId, await this.visibility.matches(memberId, this.scope.condition(access, 'member.write', members.id)));
  }

  async forMember(memberId: string, canWrite: boolean): Promise<ChangeRequestList> {
    return { items: (await this.repo.forMember(memberId)).map((row) => this.view(row, canWrite)) };
  }

  async withdraw(memberId: string, id: string): Promise<void> {
    if (!(await this.repo.withdraw(memberId, id))) throw ProblemException.notFound();
    this.audit.change({ field: 'changeRequest', oldValue: 'open', newValue: 'withdrawn', memberId });
  }

  async inbox(access: AccessContext, query: RequestsInboxQuery): Promise<RequestsInboxResponse> {
    if (!access.anyEnsemble.has('member.write') && !access.has('member.applications')) throw ProblemException.forbidden();
    const writable = this.scope.condition(access, 'member.write', members.id);
    const changes = query.type === 'application' ? [] : await this.repo.inbox(writable, query.state);
    const open = query.state === 'open' ? changes : await this.repo.inbox(writable, 'open');
    return {
      items: changes.map(({ request, firstName, lastName }) => ({
        id: request.id,
        type: 'change' as const,
        name: `${firstName} ${lastName}`,
        memberId: request.memberId,
        fields: CHANGE_FIELDS.filter((f) => f in request.changes),
        state: request.state as ChangeRequest['state'],
        createdAt: request.createdAt.toISOString(),
        validFrom: request.validFrom,
        application: null,
      })),
      counts: { open: open.length },
    };
  }

  async detail(access: AccessContext, id: string): Promise<ChangeRequest> {
    const row = await this.repo.byId(id);
    if (!row) throw ProblemException.notFound();
    await this.assertWritable(access, row.request.memberId);
    return this.view(row, true);
  }

  async apply(access: AccessContext, user: { id: string; name: string }, id: string): Promise<ChangeRequest> {
    await this.assertWritable(access, (await this.repo.byId(id))?.request.memberId);
    const result = await this.repo.decide(id, { kind: 'apply', today: this.scope.today() }, { userId: user.id, name: user.name });
    if (result.status === 'not-found' || result.status === 'not-open') throw this.problem(result.status);
    if (result.status === 'applied') this.audit.diff(result.before, result.row.changes, { memberId: result.row.memberId });
    else this.audit.change({ field: 'changeRequest', oldValue: 'open', newValue: `scheduled ${result.row.validFrom}`, memberId: result.row.memberId });
    return this.detail(access, id);
  }

  async reject(access: AccessContext, user: { id: string; name: string }, id: string, reason: string): Promise<ChangeRequest> {
    await this.assertWritable(access, (await this.repo.byId(id))?.request.memberId);
    const result = await this.repo.decide(id, { kind: 'reject', reason }, { userId: user.id, name: user.name });
    if (result.status === 'not-found' || result.status === 'not-open') throw this.problem(result.status);
    this.audit.change({ field: 'changeRequest', oldValue: 'open', newValue: 'rejected', memberId: result.row.memberId });
    return this.detail(access, id);
  }

  private problem(status: 'not-found' | 'not-open'): ProblemException {
    return status === 'not-found' ? ProblemException.notFound() : ProblemException.conflict('conflict', 'Request already decided');
  }

  private async assertWritable(access: AccessContext, memberId: string | undefined): Promise<void> {
    if (!memberId || !(await this.visibility.matches(memberId, this.scope.condition(access, 'member.read', members.id)))) throw ProblemException.notFound();
    if (!(await this.visibility.matches(memberId, this.scope.condition(access, 'member.write', members.id)))) throw ProblemException.forbidden();
  }
}
