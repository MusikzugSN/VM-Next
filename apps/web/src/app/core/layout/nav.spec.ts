import type { Permission } from '@vm-web/shared';

import { initials } from '../branding/branding.store';
import { canSee, isActive, isMyArea, MOBILE_NAV, mobileNavFor, NAV_SECTIONS, navContext, sectionPathFor } from './nav';

describe('navigation', () => {
  const visible = (isMember: boolean, permissions: Permission[]) =>
    NAV_SECTIONS.flatMap((s) => s.items)
      .filter((item) => canSee(item.access, { isMember, can: (p) => permissions.includes(p) }))
      .map((item) => item.path);

  it('shows the voice switcher only in Mein Bereich (M-2)', () => {
    expect(['/me', '/me/folders/x', '/me?tab=1'].map(isMyArea)).toEqual([true, true, true]);
    expect(['/library', '/system/users', '/members', '/print', '/media'].map(isMyArea)).toEqual([false, false, false, false, false]);
  });

  it('shows a musician only Mein Bereich and Drucken', () => {
    expect(visible(true, ['sheet.upload'])).toEqual(['/me', '/me/folders', '/me/events', '/me/tags', '/me/uploads', '/me/profile', '/print']);
  });

  it('shows the claims in Mein Bereich only where an ensemble keeps accounts (BU-13)', () => {
    const claims = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.path === '/me/claims');
    const seen = (canClaim: boolean) => !!claims && canSee(claims.access, { isMember: true, can: () => false, canClaim });
    expect([seen(true), seen(false)]).toEqual([true, false]);
  });

  it('shows the library to librarians, but not the club settings (E-2)', () => {
    const paths = visible(true, ['score.view', 'score.edit', 'sheet.approve', 'folder.view', 'event.view', 'tag.view', 'voice.view']);
    expect(paths).toContain('/library/review');
    expect(paths).not.toContain('/system/settings');
    expect(paths).not.toContain('/system/users');
  });

  it('links the section in the breadcrumbs only to a page the person may open (E-2)', () => {
    const link = (key: string, preferred: string | undefined, permissions: Permission[]) =>
      sectionPathFor(key, preferred, { isMember: true, can: (p) => permissions.includes(p) });
    expect(link('nav.system.section', '/system/users', ['user.view', 'config.view'])).toBe('/system/users');
    expect(link('nav.system.section', '/system/users', ['config.view'])).toBe('/system/settings');
    expect(link('nav.library.section', '/library/scores', ['event.view'])).toBe('/library/events');
    expect(link('nav.system.section', '/system/users', [])).toBeUndefined();
    expect(link('unknown', '/anywhere', [])).toBe('/anywhere');
  });

  it('shows the ensembles also to people who may only see members (R-3, S-2)', () => {
    expect(visible(true, ['member.view'])).toContain('/system/ensembles');
    expect(visible(true, ['score.view'])).not.toContain('/system/ensembles');
  });

  it('shows the member settings only to people who may read them (V-46)', () => {
    expect(visible(true, ['member.settings-read'])).toContain('/members/settings');
    expect(visible(true, ['member.read', 'member.write'])).not.toContain('/members/settings');
  });

  it('shows tasks to writers and request handlers, the archive to readers and the audit log only to admins (V-23, V-25, V-30)', () => {
    expect(visible(true, ['member.write'])).toContain('/members/tasks');
    expect(visible(true, ['member.applications'])).toContain('/members/tasks');
    expect(visible(true, ['member.write'])).not.toContain('/members/tasks/forms');
    expect(visible(true, ['member.read'])).toContain('/members/archive');
    expect(visible(true, ['member.read'])).not.toContain('/members/tasks');
    expect(visible(true, ['member.write'])).not.toContain('/members/tasks/honors');
    expect(visible(true, ['member.read', 'member.write', 'member.delete'])).not.toContain('/members/audit');
    const audit = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.path === '/members/audit');
    expect(audit && canSee(audit.access, { isMember: true, isAdmin: true, can: () => true })).toBe(true);
  });

  it('shows the member list with member.read and keeps it inactive in the settings (V-56)', () => {
    expect(visible(true, ['member.read'])).toContain('/members');
    expect(visible(true, ['member.settings-read'])).not.toContain('/members');
    const list = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.path === '/members');
    expect(list && isActive(list, '/members/0193f2a4-5b6c-7d8e-9f01-23456789abcd')).toBe(true);
    expect(list && isActive(list, '/members/settings')).toBe(false);
  });

  it('keeps the list entry active on its detail pages', () => {
    const all = NAV_SECTIONS.flatMap((s) => s.items);
    const item = (path: string) => all.find((i) => i.path === path) ?? all[0];
    expect(isActive(item('/library/folders'), '/library/folders/abc?tab=x')).toBe(true);
    expect(isActive(item('/me'), '/me/folders')).toBe(false);
    expect(isActive(item('/me'), '/me/scores/abc')).toBe(true);
    expect(isActive(item('/me/tags'), '/me/tags/club/abc')).toBe(true);
    expect(isActive(item('/library/scores'), '/library/scores-x')).toBe(false);
  });

  it('marks the list a score was opened from (M-4, M-5)', () => {
    const active = (url: string) => MOBILE_NAV.me.filter((item) => isActive(item, url)).map((item) => item.path);
    expect(active('/me/scores/abc')).toEqual(['/me']);
    expect(active('/me/scores/abc?folderId=f1')).toEqual(['/me/folders']);
    expect(active('/me/scores/abc?voice=1&eventId=e1')).toEqual(['/me/events']);
    expect(active('/me/scores/abc?tagId=t1')).toEqual(['/me']);
  });

  it('has the four phone destinations of the Design Guideline in Mein Bereich', () => {
    expect(MOBILE_NAV.me.map((item) => item.path)).toEqual(['/me', '/me/folders', '/me/events', '/me/profile']);
  });

  describe('phone bar by area', () => {
    const librarian = { isMember: true, can: (p: Permission) => ['score.view', 'sheet.approve', 'folder.view', 'event.view'].includes(p) };
    const paths = (url: string, check = librarian) => mobileNavFor(url, check).map((item) => item.path);

    it('recognises the library area', () => {
      expect(navContext('/library/scores/abc?tab=voices')).toBe('library');
      expect(navContext('/library')).toBe('library');
      expect(navContext('/me/folders')).toBe('me');
      expect(navContext('/library-x')).toBe('me');
      expect(navContext('/system/users')).toBe('me');
    });

    it('shows the library destinations with a way back to Mein Bereich', () => {
      expect(paths('/library/review')).toEqual(['/me', '/library/scores', '/library/review', '/library/folders', '/library/events']);
    });

    it('keeps the Mein Bereich bar outside the library', () => {
      expect(paths('/me/events')).toEqual(['/me', '/me/folders', '/me/events', '/me/profile']);
      expect(paths('/print')).toEqual(['/me', '/me/folders', '/me/events', '/me/profile']);
    });

    it('hides library destinations without permission', () => {
      const reviewer = { isMember: true, can: (p: Permission) => p === 'sheet.approve' };
      expect(paths('/library/review', reviewer)).toEqual(['/me', '/library/review']);
    });

    it('falls back to Mein Bereich when no library destination is allowed', () => {
      const musician = { isMember: true, can: () => false };
      expect(paths('/library/tags', musician)).toEqual(['/me', '/me/folders', '/me/events', '/me/profile']);
    });

    it('marks only the current library destination as active', () => {
      const active = mobileNavFor('/library/folders/abc', librarian).filter((item) => isActive(item, '/library/folders/abc'));
      expect(active.map((item) => item.path)).toEqual(['/library/folders']);
    });

    it('carries the review counter and short labels', () => {
      const items = mobileNavFor('/library/scores', librarian);
      expect(items.find((item) => item.path === '/library/review')?.badge).toBe('review');
      expect(items.map((item) => item.labelKey)).toEqual([
        'nav.me.start',
        'nav.library.scores',
        'nav.library.review',
        'nav.me.folders',
        'nav.me.events',
      ]);
    });
  });
});

describe('initials', () => {
  it.each([
    ['Musikzug Musterstadt', 'MM'],
    ['Lena Maier', 'LM'],
    ['Stadtkapelle Bad-Waldsee', 'SW'],
    ['VM-Web', 'VW'],
    ['Ötzi', 'ÖT'],
  ])('%s → %s', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
