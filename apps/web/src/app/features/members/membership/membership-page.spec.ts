import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { familyMembership, MEMBERSHIP_ID, tomCase } from './membership-fixture';
import { MembershipPage } from './membership-page';

registerLocaleData(localeDe);

async function render(canWrite = true) {
  setViewportWidth(1440);
  const posts: Array<{ url: string; body: unknown }> = [];
  const api = {
    get: (url: string) => of(url.endsWith('/nav-counts') ? { checks: 1 } : familyMembership(canWrite)),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return of({ active: true, activeFrom: '2026-10-01', referenceDay: '2027-01-01', items: [] });
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      MembershipPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MembershipPage);
  fixture.componentRef.setInput('membershipId', MEMBERSHIP_ID);
  await fixture.whenStable();
  return { fixture, posts, el: fixture.nativeElement as HTMLElement };
}

describe('MembershipPage (V-9, V-11, V-13, V-56)', () => {
  it('shows model, payer, occupancy against the limits and the persons', async () => {
    const { el } = await render();
    const text = el.textContent ?? '';
    expect(el.querySelector('h1')?.textContent).toContain('Familie Becker');
    expect(text).toContain('Beitrag zahlt Anna Becker');
    expect(text).toContain('2 von 2');
    expect(text).toContain('2027: 3 von 2');
    expect(text).toContain('Kind (17)');
    expect(text).toContain('Erwachsen (18)');
  });

  it('lists unreadable persons without name', async () => {
    const { el } = await render();
    expect(el.textContent).toContain('1 weitere Person');
  });

  it('shows the year-end hint with its suggestions and resolves one by click', async () => {
    const { el, fixture, posts } = await render();
    expect(el.textContent).toContain('Tom Becker wird 18 und zählt als erwachsen: 3 Erwachsene, erlaubt sind 2.');
    const own = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Eigene Mitgliedschaft'));
    own?.click();
    await fixture.whenStable();
    expect(posts).toEqual([{ url: `/internal/v1/checks/year-end/${encodeURIComponent(tomCase.id)}/resolve`, body: { action: 'own-membership' } }]);
  });

  it('hides all actions without member.write', async () => {
    const { el } = await render(false);
    const labels = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).not.toContain('Person hinzufügen');
    expect(labels).not.toContain('Austragen');
    expect(labels.some((l) => l?.includes('Eigene Mitgliedschaft'))).toBe(false);
  });
});
