import { ALL_PERMISSIONS, PERMISSION_MODULES, permissionScope, withImpliedPermissions } from './permissions.schema';

describe('member permissions (V-56)', () => {
  it('lets writing include reading and deleting include writing', () => {
    expect(withImpliedPermissions(['member.write'])).toEqual(['member.read', 'member.write']);
    expect(withImpliedPermissions(['member.delete'])).toEqual(['member.read', 'member.write', 'member.delete']);
    expect(withImpliedPermissions(['member.read', 'score.view'])).toEqual(['score.view', 'member.read']);
  });

  it('keeps creating separate from writing and deleting', () => {
    expect(withImpliedPermissions(['member.create'])).toEqual(['member.read', 'member.create']);
    expect(withImpliedPermissions(['member.delete'])).not.toContain('member.create');
  });

  it('lets maintaining criminal records and rules include seeing them', () => {
    expect(withImpliedPermissions(['member.criminal-record'])).toEqual(['member.criminal-record-read', 'member.criminal-record']);
    expect(withImpliedPermissions(['member.settings'])).toEqual(['member.settings-read', 'member.settings']);
    expect(withImpliedPermissions(['member.settings-read'])).toEqual(['member.settings-read']);
  });

  it('shows every permission exactly once in the matrix, one scope per row (R-7)', () => {
    const rows = PERMISSION_MODULES.flatMap((m) => m.rows);
    expect(rows.flatMap((r) => Object.values(r.cells)).sort()).toEqual([...ALL_PERMISSIONS].sort());
    for (const row of rows) expect(new Set(Object.values(row.cells).map(permissionScope)).size).toBe(1);
  });

  it('applies the member rights per ensemble, the club rights club-wide', () => {
    expect(permissionScope('member.read')).toBe('ensemble');
    expect(permissionScope('member.reports')).toBe('ensemble');
    expect(permissionScope('member.settings')).toBe('club');
    expect(permissionScope('member.criminal-record')).toBe('club');
  });
});
