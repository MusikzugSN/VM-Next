import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { idSchema } from '@vm-web/shared';
import { mergeMap, Observable } from 'rxjs';
import type { AuthenticatedRequest } from '../../access/decorators';
import { AuditRecorder, type RecordedChange } from './audit-recorder';
import { AUDIT_KEY, type AuditSpec } from './audit.decorator';
import { AuditRepository, type AuditEntryInput } from './audit.repository';

export function auditEntriesOf(spec: AuditSpec, actor: { userId: string; userName: string; memberId: string | null }, changes: readonly RecordedChange[]): AuditEntryInput[] {
  const base = { kind: spec.kind, userId: actor.userId, userName: actor.userName, block: spec.block };
  if ((spec.kind !== 'change' && spec.kind !== 'mail') || changes.length === 0) {
    const subjects = [...new Set(changes.flatMap((c) => (c.memberId ? [c.memberId] : [])))];
    const memberIds = subjects.length ? subjects : [actor.memberId];
    return memberIds.map((memberId) => ({ ...base, memberId, field: null, oldValue: null, newValue: null }));
  }
  return changes.map((c) => ({ ...base, memberId: c.memberId === undefined ? actor.memberId : c.memberId, field: c.field, oldValue: c.oldValue, newValue: c.newValue }));
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuditRecorder) private readonly recorder: AuditRecorder,
    @Inject(AuditRepository) private readonly repo: AuditRepository,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const spec = this.reflector.get<AuditSpec | undefined>(AUDIT_KEY, context.getHandler());
    if (!spec) return next.handle();

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = req.vmweb?.user;
    if (!user) throw new Error('@Audit used on a route without session');
    const param = req.params?.[spec.memberParam];
    const memberId = idSchema.safeParse(param).success ? (param as string) : null;
    const changes: RecordedChange[] = [];

    return new Observable((subscriber) =>
      this.recorder.run(changes, () =>
        next
          .handle()
          .pipe(
            mergeMap(async (value: unknown) => {
              await this.repo.insert(auditEntriesOf(spec, { userId: user.id, userName: user.name, memberId }, changes));
              return value;
            }),
          )
          .subscribe(subscriber),
      ),
    );
  }
}
