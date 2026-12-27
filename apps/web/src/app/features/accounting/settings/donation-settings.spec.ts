import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { EMPTY_DONATION_SETTINGS, type DonationParty, type DonationSettings } from '@vm-web/shared';
import { of } from 'rxjs';

import accounting from '../../../../../public/translate/de-DE/accounting.scope.json';
import global from '../../../../../public/translate/de-DE/global.json';
import { ApiClient } from '../../../core/api/api-client';
import { provideActionIcons } from '../../../shared/ui/action-icons';
import { DonationSettingsCard } from './donation-settings';

const CLUB: DonationParty = { name: 'Musikverein Talheim e. V.', street: 'Am Bach 1', postalCode: '12345', city: 'Talheim' };
const SETTINGS: DonationSettings = {
  ...EMPTY_DONATION_SETTINGS,
  notice: 'exemption',
  noticeOn: '2024-03-05',
  taxOffice: 'Talheim',
  taxNumber: '12/345/67890',
  assessmentPeriod: '2022',
  purposes: 'Kunst und Kultur',
  signer: 'Alex Beispiel',
};

describe('DonationSettingsCard (BU-18)', () => {
  async function render(donations: DonationSettings, legalIssuer: DonationParty | null, today = '2026-05-10') {
    const posts: unknown[] = [];
    await TestBed.configureTestingModule({
      imports: [DonationSettingsCard, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'accounting/de-DE': accounting }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [provideActionIcons(), { provide: ApiClient, useValue: { postVoid: (_: string, body: unknown) => (posts.push(body), of(undefined)) } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(DonationSettingsCard);
    fixture.componentRef.setInput('donations', donations);
    fixture.componentRef.setInput('legalIssuer', legalIssuer);
    fixture.componentRef.setInput('today', today);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const change = async (label: string, value: string) => {
      const field = [...host.querySelectorAll('label')].find((candidate) => candidate.textContent?.includes(label))?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select');
      if (!field) throw new Error(`No field "${label}"`);
      field.value = value;
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      host.querySelector('form')?.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { posts, change, text: () => (host.textContent ?? '').replace(/\s+/g, ' ') };
  }

  it('names what is missing and saves partial data', async () => {
    const card = await render(EMPTY_DONATION_SETTINGS, null);
    expect(card.text()).toContain('fehlt noch: Name und Anschrift des Vereins, Art des Bescheids');
    await card.change('Finanzamt', 'Talheim');
    expect(card.posts).toEqual([{ ...EMPTY_DONATION_SETTINGS, taxOffice: 'Talheim' }]);
  });

  it('shows name and address from the imprint and how long the notice counts', async () => {
    const card = await render(SETTINGS, CLUB);
    expect(card.text()).toContain('Musikverein Talheim e. V., Am Bach 1, 12345 Talheim');
    expect(card.text()).toContain('5 Jahre möglich, bis zum 05.03.2029.');
    expect(card.text()).not.toContain('fehlt noch');
    await card.change('Art des Bescheids', 'statutes');
    expect(card.posts).toEqual([{ ...SETTINGS, notice: 'statutes', assessmentPeriod: null }]);
    expect(card.text()).toContain('3 Jahre möglich, bis zum 05.03.2027.');
  });

  it('warns about an expired notice and does not save a wrong period', async () => {
    const card = await render(SETTINGS, CLUB, '2029-03-06');
    expect(card.text()).toContain('Dieser Bescheid galt 5 Jahre, bis zum 05.03.2029.');
    await card.change('Letzter Veranlagungszeitraum', '22');
    expect(card.posts).toEqual([]);
    expect(card.text()).toContain('Das Format stimmt nicht.');
  });
});
