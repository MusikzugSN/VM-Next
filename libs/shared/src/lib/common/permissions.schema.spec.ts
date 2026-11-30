import { permissionScope, withImpliedPermissions } from './permissions.schema';

describe('member permissions (V-56)', () => {
  it('lets writing include reading and deleting include writing', () => {
    expect(withImpliedPermissions(['member.write'])).toEqual(['member.read', 'member.write']);
    expect(withImpliedPermissions(['member.delete'])).toEqual(['member.read', 'member.write', 'member.delete']);
    expect(withImpliedPermissions(['member.read', 'score.view'])).toEqual(['score.view', 'member.read']);
  });

  it('applies the member rights per ensemble, the club rights club-wide', () => {
    expect(permissionScope('member.read')).toBe('ensemble');
    expect(permissionScope('member.reports')).toBe('ensemble');
    expect(permissionScope('member.settings')).toBe('club');
    expect(permissionScope('member.criminal-record')).toBe('club');
  });
});
