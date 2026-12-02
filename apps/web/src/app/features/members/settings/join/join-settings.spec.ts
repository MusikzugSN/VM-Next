import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { DEFAULT_JOIN_SETTINGS, type JoinSettingsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../../public/translate/de-DE/global.json';
import members from '../../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../../core/api/api-client';
import { JoinSettingsComponent } from './join-settings';

registerLocaleData(localeDe);

const view = (mailConfigured: boolean): JoinSettingsResponse => ({
  settings: DEFAULT_JOIN_SETTINGS,
  mailConfigured,
  publicUrl: 'https://vm.example.org/aufnahme',
  models: [{ key: 'active', name: 'Aktiv', annualFeeCents: 6600, feeIsMinimum: false }],
  consentTypes: [],
  statuses: [{ key: 'active', name: 'Aktiv' }],
});

async function render(mailConfigured: boolean) {
  const post = vi.fn((_url: string, body: unknown) => of({ ...view(mailConfigured), settings: body }));
  await TestBed.configureTestingModule({
    imports: [JoinSettingsComponent, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    providers: [{ provide: ApiClient, useValue: { get: () => of(view(mailConfigured)), post } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(JoinSettingsComponent);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, post };
}

const button = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

describe('JoinSettings (V-31, V-32)', () => {
  it('cannot be switched on without mail', async () => {
    const { el } = await render(false);
    expect(el.textContent).toContain('eingerichteten E-Mail-Versand');
    const on = button(el, 'Einschalten');
    expect(on.disabled || on.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('saves field modes and models and switches on', async () => {
    const { fixture, el, post } = await render(true);
    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'required';
    select.dispatchEvent(new Event('change'));
    (el.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await fixture.whenStable();
    button(el, 'Einschalten').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/member-settings/join-settings/save'), expect.objectContaining({ enabled: true, modelKeys: ['active'], fields: expect.objectContaining({ address: 'required' }) }), expect.anything());
    expect(el.textContent).toContain('Eingeschaltet');
  });
});
