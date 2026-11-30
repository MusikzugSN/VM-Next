import { permissionScope, type Permission } from '@vm-web/shared';
import type { AccessContext } from './access-context';

export function mayOnMember(access: AccessContext, permission: Permission, memberEnsembleIds: readonly string[]): boolean {
  if (access.isAdmin) return true;
  if (permissionScope(permission) !== 'ensemble') return access.has(permission);
  if (memberEnsembleIds.length === 0) return access.anyEnsemble.has(permission);
  return memberEnsembleIds.some((ensembleId) => access.has(permission, ensembleId));
}
