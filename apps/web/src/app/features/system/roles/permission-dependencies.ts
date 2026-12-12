import { IMPLIED_PERMISSIONS, PERMISSION_MODULES, type Permission } from '@vm-web/shared';

const REQUIREMENTS = new Map<Permission, ReadonlySet<Permission>>(
  PERMISSION_MODULES.flatMap(({ rows }) => rows).flatMap(({ cells }) =>
    Object.values(cells).map((permission) => [permission, new Set([...(cells.view && cells.view !== permission ? [cells.view] : []), ...(IMPLIED_PERMISSIONS[permission] ?? [])])] as const),
  ),
);

export function withDependencies(current: ReadonlySet<Permission>, permission: Permission, on: boolean): ReadonlySet<Permission> {
  if (on) return new Set([...current, permission, ...(REQUIREMENTS.get(permission) ?? [])]);
  return new Set([...current].filter((p) => p !== permission && !REQUIREMENTS.get(p)?.has(permission)));
}
