import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { HonorsDueResponse, HonorsProposalsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { HonorsPage } from './honors-page';
import { downloadOptions } from '../../../shared/ui/download-menu.testing';

registerLocaleData(localeDe);

const ANNA = '01900000-0000-7000-8000-000000000301';
const JAN = '01900000-0000-7000-8000-000000000302';
const YEAR = new Date().getFullYear();
const names = { rules: { bronze: 'Bronzene Ehrennadel', pin: 'Verdienstnadel' }, types: {} };

const due: HonorsDueResponse = {
  year: YEAR,
  names,
  items: [
    {
      id: `bronze.${ANNA}`,
      member: { id: ANNA, name: 'Anna Becker' },
      rule: { key: 'bronze', name: 'Bronzene Ehrennadel', awardedBy: 'federation' },
      basis: [{ condition: { type: 'active-years', years: 10 }, reachedOn: `${YEAR}-03-01` }],
      reachedOn: `${YEAR}-03-01`,
      consent: 'missing',
      fromProposal: false,
      canWrite: true,
    },
  ],
};

const proposals: HonorsProposalsResponse = {
  year: YEAR,
  names,
  items: [
    {
      id: `pin.${JAN}.${YEAR}`,
      member: { id: JAN, name: 'Jan Becker' },
      rule: { key: 'pin', name: 'Verdienstnadel', awardedBy: 'federation', reason: 'required' },
      basis: [
        { condition: { type: 'office-years', years: 10, offices: ['Vorsitz'] }, reachedOn: `${YEAR - 2}-01-01` },
        { condition: { type: 'age', years: 90 }, reachedOn: null },
      ],
      reachedOn: `${YEAR - 2}-01-01`,
      state: 'open',
      reason: null,
      canWrite: true,
    },
  ],
};

async function render(tab?: string, canReport = true) {
  setViewportWidth(1440);
  const posts: Array<{ url: string; body: unknown }> = [];
  const api = {
    get: (url: string) => of(url.endsWith('/due') ? due : url.endsWith('/proposals') ? proposals : { year: YEAR, items: [] }),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return of(url.endsWith('/decide') ? { ...proposals, items: [] } : { year: YEAR, items: [] });
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      HonorsPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: api },
      { provide: SessionStore, useValue: { can: (p: string) => p !== 'member.reports' || canReport } },
      { provide: LOCALE_ID, useValue: 'de-DE' },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(HonorsPage);
  if (tab) fixture.componentRef.setInput('tab', tab);
  await fixture.whenStable();
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { fixture, el: fixture.nativeElement as HTMLElement, posts, settle };
}

describe('HonorsPage (V-19)', () => {
  it('lists due honors with basis and missing consent and offers the exports', async () => {
    const { el, fixture } = await render();
    const row = el.querySelector('tbody tr');
    expect(row?.textContent).toContain('Anna Becker');
    expect(row?.textContent).toContain('10 aktive Jahre');
    expect(row?.textContent).toContain('Fehlt');
    expect([...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim())).toContain(`Fällig ${YEAR} · 1`);
    expect(downloadOptions(fixture).map((option) => option.href)).toContain(`/internal/v1/honors/export?year=${YEAR}&format=pdf&target=association`);
  });

  it('hides the exports without member.reports', async () => {
    const { fixture } = await render(undefined, false);
    expect(downloadOptions(fixture)).toHaveLength(0);
  });

  it('awards the selected honors with date and occasion', async () => {
    const { el, posts, settle } = await render();
    const box = el.querySelector<HTMLInputElement>('tbody input[type="checkbox"]') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await settle();
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Ausgewählte vergeben'))?.click();
    await settle();
    document.querySelector<HTMLButtonElement>('vm-dialog button[type="submit"], button[type="submit"][form]')?.click();
    await settle();
    expect(posts[0]).toMatchObject({ url: '/internal/v1/honors/award', body: { items: [{ memberId: ANNA, ruleKey: 'bronze' }], occasion: null } });
  });

  it('shows proposals with the fulfilled conditions only and needs a reason when the rule asks for one', async () => {
    const { el, posts, settle } = await render('proposals');
    const row = el.querySelector('tbody tr');
    expect(row?.textContent).toContain('10 Jahre als Vorsitz');
    expect(row?.textContent).not.toContain('Alter 90');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Annehmen')?.click();
    await settle();
    const submit = document.querySelector<HTMLButtonElement>('button[type="submit"][form]');
    expect(submit?.disabled).toBe(false);
    submit?.click();
    await settle();
    expect(posts).toHaveLength(0);
    expect(document.querySelector('[role="dialog"] :is([aria-invalid="true"], [role="alert"])')).not.toBeNull();
    const reason = document.querySelector<HTMLTextAreaElement>('textarea') as HTMLTextAreaElement;
    reason.value = 'Langjähriger Vorsitz';
    reason.dispatchEvent(new Event('input'));
    await settle();
    submit?.click();
    await settle();
    expect(posts[0]).toMatchObject({ url: `/internal/v1/honors/proposals/${encodeURIComponent(`pin.${JAN}.${YEAR}`)}/decide`, body: { decision: 'approve', reason: 'Langjähriger Vorsitz' } });
  });
});
