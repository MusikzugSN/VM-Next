import type { Permission } from '@vm-web/shared';

import { withDependencies } from './roles/permission-dependencies';
import { optionsFromText } from '../library/ui/field-draft';

describe('permission matrix', () => {
  const set = (...p: Permission[]) => new Set<Permission>(p);

  it('turns on view together with another action of the area', () => {
    expect([...withDependencies(set(), 'score.edit', true)].sort()).toEqual(['score.edit', 'score.view']);
  });

  it('removes all actions of the area when view is turned off', () => {
    const next = withDependencies(set('score.view', 'score.edit', 'folder.view'), 'score.view', false);
    expect([...next]).toEqual(['folder.view']);
  });

  it('adds config.view for config.edit, but nothing for upload', () => {
    expect([...withDependencies(set(), 'config.edit', true)].sort()).toEqual(['config.edit', 'config.view']);
    expect([...withDependencies(set(), 'sheet.upload', true)]).toEqual(['sheet.upload']);
  });

  it('follows the member rights: writing needs reading, deleting needs writing, creating stays separate (R-3)', () => {
    expect([...withDependencies(set(), 'member.write', true)].sort()).toEqual(['member.read', 'member.write']);
    expect([...withDependencies(set(), 'member.delete', true)].sort()).toEqual(['member.delete', 'member.read', 'member.write']);
    expect([...withDependencies(set('member.read', 'member.create', 'member.write', 'member.delete'), 'member.write', false)].sort()).toEqual(['member.create', 'member.read']);
    expect([...withDependencies(set('member.read', 'member.create', 'member.write', 'score.view'), 'member.read', false)]).toEqual(['score.view']);
  });

  it('keeps rights apart that only share the prefix', () => {
    expect([...withDependencies(set('member.read', 'member.view'), 'member.view', false)]).toEqual(['member.read']);
    expect([...withDependencies(set(), 'member.settings', true)].sort()).toEqual(['member.settings', 'member.settings-read']);
  });
});

describe('optionsFromText', () => {
  it('keeps ids of unchanged labels and drops empty lines and duplicates', () => {
    const existing = [{ id: 'a', label: 'Leicht' }];
    expect(optionsFromText('Leicht\n\n Schwer \nSchwer', existing)).toEqual([{ id: 'a', label: 'Leicht' }, { label: 'Schwer' }]);
  });
});
