import * as z from 'zod';

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const permissionScopeSchema = z.enum(['ensemble', 'any-ensemble', 'club']);
export type PermissionScope = z.infer<typeof permissionScopeSchema>;

export const PERMISSION_AREAS = {
  score: 'any-ensemble',
  voice: 'any-ensemble',
  tag: 'any-ensemble',
  folder: 'ensemble',
  event: 'ensemble',
  user: 'club',
  role: 'club',
  ensemble: 'club',
} as const satisfies Record<string, PermissionScope>;
export type PermissionArea = keyof typeof PERMISSION_AREAS;

export const SINGLE_PERMISSIONS = {
  'sheet.upload': 'any-ensemble',
  'sheet.approve': 'any-ensemble',
  'member.view': 'ensemble',
  'config.view': 'club',
  'config.edit': 'club',
  'member.read': 'ensemble',
  'member.create': 'ensemble',
  'member.write': 'ensemble',
  'member.delete': 'ensemble',
  'member.criminal-record-read': 'club',
  'member.criminal-record': 'club',
  'member.applications': 'club',
  'member.reports': 'ensemble',
  'member.settings-read': 'club',
  'member.settings': 'club',
  'ensemble.print-setup': 'ensemble',
  'accounting.view': 'ensemble',
  'accounting.book': 'ensemble',
  'accounting.receipts': 'ensemble',
  'accounting.close': 'club',
  'accounting.audit': 'club',
  'accounting.settings': 'club',
} as const satisfies Record<string, PermissionScope>;

type AreaPermission = `${PermissionArea}.${PermissionAction}`;
export type Permission = AreaPermission | keyof typeof SINGLE_PERMISSIONS;

export const ALL_PERMISSIONS: readonly Permission[] = [
  ...(Object.keys(PERMISSION_AREAS) as PermissionArea[]).flatMap((area) =>
    PERMISSION_ACTIONS.map((action) => `${area}.${action}` as const),
  ),
  ...(Object.keys(SINGLE_PERMISSIONS) as (keyof typeof SINGLE_PERMISSIONS)[]),
];

export const permissionSchema = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);

export const IMPLIED_PERMISSIONS: Partial<Record<Permission, readonly Permission[]>> = {
  'member.create': ['member.read'],
  'member.write': ['member.read'],
  'member.delete': ['member.write', 'member.read'],
  'member.criminal-record': ['member.criminal-record-read'],
  'member.settings': ['member.settings-read'],
  'accounting.book': ['accounting.view', 'accounting.receipts'],
};

type MatrixCells = Partial<Record<PermissionAction, Permission>>;
export interface PermissionMatrixRow {
  row: string;
  cells: MatrixCells;
}

const areaRow = (area: PermissionArea): PermissionMatrixRow => ({
  row: area,
  cells: Object.fromEntries(PERMISSION_ACTIONS.map((action) => [action, `${area}.${action}`])) as MatrixCells,
});

export const PERMISSION_MODULES: readonly { module: string; rows: readonly PermissionMatrixRow[] }[] = [
  {
    module: 'library',
    rows: [
      areaRow('score'),
      areaRow('voice'),
      areaRow('tag'),
      areaRow('folder'),
      areaRow('event'),
      { row: 'sheet-upload', cells: { create: 'sheet.upload' } },
      { row: 'sheet-approve', cells: { edit: 'sheet.approve' } },
      { row: 'print-setup', cells: { edit: 'ensemble.print-setup' } },
    ],
  },
  {
    module: 'members',
    rows: [
      { row: 'member', cells: { view: 'member.read', create: 'member.create', edit: 'member.write', delete: 'member.delete' } },
      { row: 'applications', cells: { edit: 'member.applications' } },
      { row: 'criminal-record', cells: { view: 'member.criminal-record-read', edit: 'member.criminal-record' } },
      { row: 'reports', cells: { view: 'member.reports' } },
      { row: 'member-settings', cells: { view: 'member.settings-read', edit: 'member.settings' } },
    ],
  },
  {
    module: 'accounting',
    rows: [
      { row: 'accounting', cells: { view: 'accounting.view', edit: 'accounting.book' } },
      { row: 'accounting-receipts', cells: { create: 'accounting.receipts' } },
      { row: 'accounting-closing', cells: { edit: 'accounting.close' } },
      { row: 'accounting-audit', cells: { edit: 'accounting.audit' } },
      { row: 'accounting-settings', cells: { edit: 'accounting.settings' } },
    ],
  },
  {
    module: 'system',
    rows: [{ row: 'accounts', cells: { view: 'member.view' } }, areaRow('user'), areaRow('role'), areaRow('ensemble'), { row: 'config', cells: { view: 'config.view', edit: 'config.edit' } }],
  },
];

export function withImpliedPermissions(permissions: Iterable<Permission>): Permission[] {
  const result = new Set<Permission>();
  for (const permission of permissions) {
    result.add(permission);
    IMPLIED_PERMISSIONS[permission]?.forEach((implied) => result.add(implied));
  }
  return ALL_PERMISSIONS.filter((p) => result.has(p));
}

export function permissionScope(permission: Permission): PermissionScope {
  const single = (SINGLE_PERMISSIONS as Record<string, PermissionScope>)[permission];
  if (single) return single;
  const area = permission.split('.')[0] as PermissionArea;
  return PERMISSION_AREAS[area];
}
