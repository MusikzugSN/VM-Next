import { inArray, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { Permission } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { memberEnsembles } from '../db/schema';

export interface MemberScope {
  readonly all: boolean;
  readonly ensembleIds: readonly string[];
}

export function memberScopeOf(access: AccessContext, permission: Permission, ...also: readonly Permission[]): MemberScope {
  if (access.isAdmin) return { all: true, ensembleIds: [] };
  const extra = also.map((p) => new Set(access.ensemblesWith(p)));
  return { all: false, ensembleIds: access.ensemblesWith(permission).filter((id) => extra.every((set) => set.has(id))) };
}

export function activeAssignment(today: string): SQL {
  return sql`(${memberEnsembles.validTo} is null or ${memberEnsembles.validTo} >= ${today})`;
}

export function visibleMemberCondition(scope: MemberScope, memberId: AnyColumn, today: string): SQL {
  if (scope.all) return sql`true`;
  if (scope.ensembleIds.length === 0) return sql`false`;
  const active = activeAssignment(today);
  const ownEnsemble = inArray(memberEnsembles.ensembleId, [...scope.ensembleIds]);
  return sql`(exists (select 1 from ${memberEnsembles} where ${memberEnsembles.memberId} = ${memberId} and ${active} and ${ownEnsemble}) or not exists (select 1 from ${memberEnsembles} where ${memberEnsembles.memberId} = ${memberId} and ${active}))`;
}
