import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { Application } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ApplicationDialog } from './application-dialog';

registerLocaleData(localeDe);

const ID = '01900000-0000-7000-8000-000000001101';
const YOUTH = '01900000-0000-7000-8000-000000001102';
const MEMBER = '01900000-0000-7000-8000-000000001103';

const application: Application = {
  id: ID,
  state: 'confirmed',
  createdAt: '2026-11-28T10:00:00.000Z',
  confirmedAt: '2026-11-28T11:00:00.000Z',
  decidedAt: null,
  decidedBy: null,
  reason: null,
  memberId: null,
  person: { firstName: 'Mia', lastName: 'Krause', birthDate: '2012-05-09', age: 14, email: 'mia@example.org', gender: null, phone: null, street: 'Bergstraße 3', postalCode: '74388', city: 'Talheim', instrument: 'Querflöte' },
  model: { key: 'youth', name: 'Jugend', annualFeeCents: 3600 },
  guardian: { firstName: 'Daniela', lastName: 'Krause', phone: '0172', email: null },
  consents: [{ id: '01900000-0000-7000-8000-000000001104', name: 'Zugang zu VM-Web', granted: true }],
  statuteFrom: '2027-01-01',
  startStatus: { key: 'candidate', name: 'Anwärter:in' },
  statuses: [
    { key: 'active', name: 'Aktiv' },
    { key: 'candidate', name: 'Anwärter:in' },
  ],
  ensembles: [{ id: YOUTH, name: 'Jugendorchester' }],
  accountPermission: true,
};

describe('ApplicationDialog (V-33, V-34)', () => {
  it('accepts with start status and own ensembles and opens the member for the account', async () => {
    const post = vi.fn(() => of({ memberId: MEMBER, canCreateAccount: true }));
    await TestBed.configureTestingModule({
      imports: [ApplicationDialog, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [provideRouter([{ path: '**', children: [] }]), { provide: ApiClient, useValue: { get: () => of(application), post, postVoid: vi.fn(() => of(undefined)) } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ApplicationDialog);
    fixture.componentRef.setInput('applicationId', ID);
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog.textContent).toContain('Aufnahmeantrag von Mia Krause');
    });
    expect(dialog.textContent).toContain('Daniela Krause wird als erziehungsberechtigte Person verknüpft.');
    expect((dialog.querySelector('select') as HTMLSelectElement).value).toBe('candidate');
    (dialog.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await fixture.whenStable();
    ([...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Annehmen') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining(`/requests/applications/${ID}/accept`), { ensembleIds: [YOUTH], statusKey: 'candidate' }, expect.anything());
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(`/members/${MEMBER}?tab=privacy`));
  });
});
