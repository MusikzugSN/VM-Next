import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { MemberMembershipResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { ANNA, familyMembership } from '../membership/membership-fixture';
import { MemberMembership } from './member-membership';

registerLocaleData(localeDe);

const response = (withMembership: boolean): MemberMembershipResponse => ({
  membership: withMembership ? familyMembership() : null,
  trainingProof: withMembership ? { provedOn: '2026-01-15', until: '2027-01-14' } : null,
  proofMonths: 12,
  proofApplicable: true,
  defaultFrom: '2026-12-01',
  today: '2026-12-01',
  canWrite: true,
  models: familyMembership().models,
});

async function render(withMembership: boolean) {
  setViewportWidth(1440);
  const api = { get: (url: string) => of(url.endsWith('/nav-counts') ? { checks: 0 } : response(withMembership)), post: () => of(response(true)) };
  await TestBed.configureTestingModule({
    imports: [
      MemberMembership,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MemberMembership);
  fixture.componentRef.setInput('memberId', ANNA);
  fixture.componentRef.setInput('name', 'Anna Becker');
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('MemberMembership (V-9, V-12)', () => {
  it('offers to create or join a membership when there is none', async () => {
    const el = await render(false);
    expect(el.textContent).toContain('Keine Mitgliedschaft');
    const labels = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).toContain('Mitgliedschaft anlegen');
    expect(labels).toContain('Zu bestehender Mitgliedschaft hinzufügen');
    expect(el.textContent).toContain('Es ist kein Nachweis hinterlegt.');
  });

  it('shows the group with a link to its page and the training proof', async () => {
    const el = await render(true);
    expect(el.querySelector('h2 a')?.textContent).toContain('Familie Becker');
    expect(el.textContent).toContain('Nachweis vom 15.01.2026, gilt bis 14.01.2027');
  });
});
