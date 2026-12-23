import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import global from '../../../../public/translate/de-DE/global.json';
import { SessionStore } from '../auth/session.store';
import { AccountingCountStore } from '../accounting/accounting-count.store';
import { MemberTasksCountStore } from '../members/member-tasks-count.store';
import { ReviewCountStore } from '../review/review-count.store';
import { NavList } from './nav-list';

async function render(url = '/me') {
  await TestBed.configureTestingModule({
    imports: [NavList, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: SessionStore, useValue: { isMember: () => true, access: () => ({ isAdmin: true }), can: () => true } },
      { provide: ReviewCountStore, useValue: { pending: signal(3) } },
      { provide: MemberTasksCountStore, useValue: { open: signal(0) } },
      { provide: AccountingCountStore, useValue: { drafts: signal(2), openReceipts: signal(4), openClaims: signal(1), canClaim: signal(true) } },
    ],
  }).compileComponents();
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(NavList);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const heading = (name: string) => [...el.querySelectorAll('h2')].find((h) => h.textContent?.includes(name));
  const list = (name: string) => heading(name)?.nextElementSibling as HTMLElement;
  const toggle = async (name: string) => {
    heading(name)?.querySelector('button')?.click();
    await fixture.whenStable();
  };
  return { fixture, heading, list, toggle };
}

describe('NavList', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('collapses a group, shows its counter there and remembers it', async () => {
    const { heading, list, toggle } = await render();
    const button = () => heading('Noten')?.querySelector('button');
    expect(button()?.getAttribute('aria-expanded')).toBe('true');
    expect(button()?.getAttribute('aria-controls')).toBe(list('Noten').id);
    await toggle('Noten');
    expect(button()?.getAttribute('aria-expanded')).toBe('false');
    expect(list('Noten').hidden).toBe(true);
    expect(button()?.textContent).toContain('3');

    TestBed.resetTestingModule();
    expect((await render()).list('Noten').hidden).toBe(true);
  });

  it('keeps the group of the current page open', async () => {
    localStorage.setItem('vm.nav.collapsed', JSON.stringify(['nav.library.section']));
    const { heading, list } = await render('/library/scores');
    expect(list('Noten').hidden).toBe(false);
    expect(heading('Noten')?.querySelector('button')).toBeNull();
  });

  it('works when the browser blocks the storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { list, toggle } = await render();
    await toggle('Noten');
    expect(list('Noten').hidden).toBe(true);
  });
});
