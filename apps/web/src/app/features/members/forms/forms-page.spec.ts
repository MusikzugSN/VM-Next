import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { FormLookupResponse, FormsOverviewResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { FormsPage } from './forms-page';

registerLocaleData(localeDe);

const ENSEMBLE = '01900000-0000-7000-8000-000000000801';
const BATCH = '01900000-0000-7000-8000-000000000802';
const MEMBER = '01900000-0000-7000-8000-000000000803';
const PHOTO = '01900000-0000-7000-8000-000000000804';
const ACCESS = '01900000-0000-7000-8000-000000000805';

const overview: FormsOverviewResponse = {
  batches: [{ id: BATCH, createdAt: '2026-11-16T10:00:00.000Z', kind: 'ensemble', ensembleName: 'Hauptorchester', createdBy: 'Sandra', count: 64, returned: 46, expired: 0, pdfAvailable: true }],
  recent: [{ memberId: MEMBER, name: 'Leon Hofmann', via: 'paper', granted: ['Fotos'], grantedBy: 'Petra Hofmann', recordedBy: 'Sandra', at: '2026-12-01T12:40:00.000Z' }],
  openConsents: 152,
  ensembles: [{ id: ENSEMBLE, name: 'Hauptorchester' }],
  today: '2026-12-01',
};

const lookup: FormLookupResponse = {
  code: 'EW-7K3Q-9M2D',
  state: 'open',
  issuedOn: '2026-11-30',
  validUntil: '2027-02-28',
  textsFrom: '2026-01-01',
  member: { id: MEMBER, name: 'Lena Hofmann', memberNumber: '0244', age: 9, needsGuardian: true },
  guardians: ['Petra Hofmann'],
  types: [
    { id: ACCESS, name: 'Zugang zu VM-Web', current: 'open' },
    { id: PHOTO, name: 'Fotos', current: 'open' },
  ],
  today: '2026-12-01',
};

async function render(code?: string) {
  setViewportWidth(1440);
  const post = vi.fn((url: string) => of(url.includes('issue-batch') ? { batchId: BATCH, count: 152 } : lookup));
  const get = vi.fn((url: string) => of(url.endsWith('/lookup') ? lookup : overview));
  await TestBed.configureTestingModule({
    imports: [
      FormsPage,
      TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true }),
    ],
    providers: [provideRouter([{ path: '**', canActivate: [() => false], children: [] }]), { provide: ApiClient, useValue: { get, post } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(FormsPage);
  if (code) fixture.componentRef.setInput('code', code);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, get, post };
}

const button = (root: ParentNode, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

describe('FormsPage (V-47, V-48)', () => {
  it('shows batches with their return rate and the latest returns', async () => {
    const { el } = await render();
    const text = el.textContent ?? '';
    expect(text).toContain('Alle mit offenen Einwilligungen · 152');
    expect(text).toContain('Hauptorchester · 64');
    expect(text).toContain('46/64');
    expect(text).toContain('Leon Hofmann');
    expect(text).toContain('erfasst von Sandra');
    expect(el.querySelector(`a[href$="/forms/batches/${BATCH}/pdf"]`)).toBeTruthy();
  });

  it('issues a batch and offers its PDF', async () => {
    const { fixture, el, post } = await render();
    button(el, 'Serien-PDF erzeugen').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/forms/issue-batch'), { kind: 'open-consents' }, expect.anything());
    expect(el.textContent).toContain('Serien-PDF herunterladen (152)');
  });

  it('records a scanned paper with yes, no and empty and asks for the guardian below 16', async () => {
    const { fixture, get, post } = await render('ew 7k3q 9m2d');
    expect(get).toHaveBeenCalledWith(expect.stringContaining('/forms/lookup'), expect.anything(), { code: 'EW-7K3Q-9M2D' });
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.textContent).toContain('Papier erfassen: Lena Hofmann');
    const radios = [...dialog.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    radios[0].click();
    radios[4].click();
    await fixture.whenStable();
    (dialog.querySelector('input[type="text"]') as HTMLInputElement).value = '';
    (dialog.querySelector('input[type="text"]') as HTMLInputElement).dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(button(dialog, 'Speichern & schließen').disabled || button(dialog, 'Speichern & schließen').getAttribute('aria-disabled') === 'true').toBe(true);
    (dialog.querySelector('input[type="text"]') as HTMLInputElement).value = 'Petra Hofmann';
    (dialog.querySelector('input[type="text"]') as HTMLInputElement).dispatchEvent(new Event('input'));
    await fixture.whenStable();
    button(dialog, 'Speichern & schließen').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining('/forms/EW-7K3Q-9M2D/record-paper'),
      { decisions: [{ consentTypeId: ACCESS, decision: 'yes' }, { consentTypeId: PHOTO, decision: 'no' }], receivedOn: '2026-12-01', grantedBy: 'Petra Hofmann' },
      expect.anything(),
    );
  });
});
