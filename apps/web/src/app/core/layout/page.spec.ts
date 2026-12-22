import { page } from './page';

describe('page', () => {
  const section = { key: 'nav.members.section', path: '/members' };

  it('leaves out the parent page when it is the page of the section', () => {
    expect(page('pages.newMember', section, { key: 'nav.members.list', path: '/members' }).data).toMatchObject({ sectionPath: '/members', parentKey: undefined, parentPath: undefined });
    expect(page('pages.report', section, { key: 'nav.members.reports', path: '/members/reports' }).data).toMatchObject({ parentKey: 'nav.members.reports', parentPath: '/members/reports' });
  });
});
