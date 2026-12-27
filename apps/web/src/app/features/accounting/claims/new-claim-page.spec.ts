import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ClaimOptionsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import accounting from '../../../../../public/translate/de-DE/accounting.scope.json';
import global from '../../../../../public/translate/de-DE/global.json';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ApiClient } from '../../../core/api/api-client';
import { NewClaimPage } from './new-claim-page';

registerLocaleData(localeDe);

const PROFILE = 'DE89370400440532013000';
const LAST = 'GB82WEST12345698765432';

async function render(ibans: Pick<ClaimOptionsResponse, 'profileIban' | 'lastIban'>) {
  const options: ClaimOptionsResponse = { today: '2026-12-27', mileageRateCents: 30, ensembles: [{ id: '01900000-0000-7000-8000-000000000701', name: 'Verein' }], projects: [], ...ibans };
  await TestBed.configureTestingModule({
    imports: [
      NewClaimPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'accounting/de-DE': accounting },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: { get: () => of(options) } }, { provide: AccountingCountStore, useValue: { refresh: () => undefined } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(NewClaimPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, input: el.querySelector('input[autocapitalize="characters"]') as HTMLInputElement, hint: () => el.querySelector('#claim-iban-hint')?.textContent ?? null };
}

describe('NewClaimPage (BU-13, BU-20)', () => {
  it('fills in the IBAN of the profile before the one of the last claim', async () => {
    const { fixture, input, hint } = await render({ profileIban: PROFILE, lastIban: LAST });
    expect(input.value).toBe('DE89 3704 0044 0532 0130 00');
    expect(hint()).toContain('aus deinem Mitgliedsprofil');
    input.value = 'GB82 WEST 1234 5698 7654 32';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(hint()).toBeNull();
  });

  it('falls back to the last claim and otherwise stays empty', async () => {
    const last = await render({ profileIban: null, lastIban: LAST });
    expect(last.input.value).toBe('GB82 WEST 1234 5698 7654 32');
    expect(last.hint()).toContain('aus deiner letzten Erstattung');
    TestBed.resetTestingModule();
    const none = await render({ profileIban: null, lastIban: null });
    expect(none.input.value).toBe('');
    expect(none.hint()).toBeNull();
  });
});
