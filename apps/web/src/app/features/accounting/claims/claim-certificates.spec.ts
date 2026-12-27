import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ClaimDetailsResponse, DonationCertificateDraftResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import accounting from '../../../../../public/translate/de-DE/accounting.scope.json';
import global from '../../../../../public/translate/de-DE/global.json';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { provideActionIcons } from '../../../shared/ui/action-icons';
import { ClaimCertificates } from './claim-certificates';

const CLAIM: ClaimDetailsResponse = {
  ibanMissing: false,
  id: 'c1',
  title: 'Bastelmaterial',
  status: 'donated',
  amountCents: 6150,
  waived: true,
  submittedBy: 'Mia Muster',
  submittedAt: '2026-05-04T10:00:00.000Z',
  ensemble: { id: 'e1', name: 'Jugendorchester' },
  project: null,
  items: [],
  iban: null,
  rejectReason: null,
  decidedBy: 'Jo',
  decidedAt: '2026-05-05T10:00:00.000Z',
  entryId: 'b1',
  isOwn: false,
  canDecide: false,
  canWithdrawDecision: false,
  canDelete: false,
  canCertify: true,
  certificates: [],
};
const CERTIFICATE = { id: 'r1', fileName: 'Zuwendungsbestätigung.pdf', mime: 'application/pdf', issuedOn: '2026-05-10', valid: true };
const DRAFT: DonationCertificateDraftResponse = {
  donor: { name: 'Mia Muster', street: null, postalCode: '12345', city: 'Talheim' },
  amountCents: 6150,
  donatedOn: '2026-05-04',
  problems: [],
  replaces: null,
};

describe('ClaimCertificates (BU-18)', () => {
  async function render(claim: ClaimDetailsResponse, draft = DRAFT, canChangeSettings = true) {
    const posts: unknown[] = [];
    await TestBed.configureTestingModule({
      imports: [ClaimCertificates, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'accounting/de-DE': accounting }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [
        provideRouter([]),
        provideActionIcons(),
        { provide: ApiClient, useValue: { get: () => of(draft), post: (_: string, body: unknown) => (posts.push(body), of({ id: 'r2' })) } },
        { provide: ActionRunner, useValue: { runOnce: async (request: () => unknown) => (request(), { value: { id: 'r2' } }) } },
        { provide: SessionStore, useValue: { can: () => canChangeSettings } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ClaimCertificates);
    fixture.componentRef.setInput('claim', claim);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => candidate.textContent?.trim() === text);
    const click = async (text: string) => {
      button(text)?.click();
      await settle();
    };
    const type = async (index: number, value: string) => {
      const field = document.querySelectorAll<HTMLInputElement>('fieldset input')[index];
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };
    return { posts, button, click, type, text: () => document.body.textContent ?? '' };
  }

  it('asks for the missing address before it creates a certificate', async () => {
    const page = await render(CLAIM);
    await page.click('Zuwendungsbestätigung anlegen');
    expect(page.text()).toContain('61,50 €');
    await page.click('Anlegen');
    expect(page.posts).toEqual([]);
    await page.type(1, 'Hauptstraße 5');
    await page.click('Anlegen');
    expect(page.posts).toEqual([{ donor: { name: 'Mia Muster', street: 'Hauptstraße 5', postalCode: '12345', city: 'Talheim' }, replacesId: null }]);
  });

  it('warns before it replaces an existing certificate', async () => {
    const page = await render({ ...CLAIM, certificates: [CERTIFICATE] }, { ...DRAFT, donor: { ...DRAFT.donor, street: 'Hauptstraße 5' }, replaces: { id: 'r1', issuedOn: '2026-05-10' } });
    await page.click('Zuwendungsbestätigung neu anlegen');
    expect(page.text()).toContain('Mit der neuen wird sie ungültig.');
    await page.click('Anlegen');
    expect(page.posts).toEqual([expect.objectContaining({ replacesId: 'r1' })]);
  });

  it('names missing settings and links to them only with the right', async () => {
    const problems: DonationCertificateDraftResponse['problems'] = ['taxOffice', 'expired'];
    const page = await render(CLAIM, { ...DRAFT, problems }, false);
    await page.click('Zuwendungsbestätigung anlegen');
    expect(page.text()).toContain('fehlen Angaben zum Verein: Finanzamt.');
    expect(page.text()).toContain('Der Bescheid des Finanzamts ist zu alt');
    expect(page.text()).toContain('Wende dich an jemanden mit Zugriff');
    expect(document.querySelector('a[href="/accounting/settings"]')).toBeNull();
    expect(page.button('Anlegen')).toBeUndefined();
  });

  it('marks a void certificate and offers the person no action', async () => {
    const page = await render({ ...CLAIM, status: 'submitted', isOwn: true, canCertify: false, certificates: [{ ...CERTIFICATE, valid: false }] });
    expect(page.text()).toContain('Ungültig');
    expect(page.text()).toContain('Gib das unterschriebene Original an die Kasse zurück');
    expect(page.button('Zuwendungsbestätigung anlegen')).toBeUndefined();
  });
});
