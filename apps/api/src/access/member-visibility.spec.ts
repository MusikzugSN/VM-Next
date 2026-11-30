import { ENS, accessOf } from '../testing/access-fixtures';
import { mayOnMember } from './member-visibility';

describe('mayOnMember (V-56)', () => {
  it('needs the right in one of the member ensembles, inherited from parents', () => {
    const writer = accessOf('orchestraMemberWriter');
    expect(mayOnMember(writer, 'member.write', [ENS.orchestra])).toBe(true);
    expect(mayOnMember(writer, 'member.write', [ENS.windClass])).toBe(true);
    expect(mayOnMember(writer, 'member.write', [ENS.youth, ENS.windClass])).toBe(true);
    expect(mayOnMember(writer, 'member.write', [ENS.youth])).toBe(false);
  });

  it('lets anyone with the right in some ensemble see members without ensemble', () => {
    expect(mayOnMember(accessOf('youthMemberReader'), 'member.read', [])).toBe(true);
    expect(mayOnMember(accessOf('musician'), 'member.read', [])).toBe(false);
  });

  it('derives member.read from member.write', () => {
    expect(mayOnMember(accessOf('orchestraMemberWriter'), 'member.read', [ENS.orchestra])).toBe(true);
    expect(mayOnMember(accessOf('youthMemberReader'), 'member.write', [ENS.youth])).toBe(false);
  });

  it('checks club permissions without looking at ensembles', () => {
    expect(mayOnMember(accessOf('youthAdminRole'), 'member.settings', [ENS.orchestra])).toBe(true);
    expect(mayOnMember(accessOf('orchestraMemberWriter'), 'member.settings', [ENS.orchestra])).toBe(false);
  });

  it('allows everything with the admin flag', () => {
    expect(mayOnMember(accessOf('adminFlag'), 'member.delete', [ENS.youth])).toBe(true);
  });
});
