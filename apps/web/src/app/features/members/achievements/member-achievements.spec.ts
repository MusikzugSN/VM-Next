import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { CriminalRecordNotesResponse, MemberHonorsResponse, MemberOfficesResponse, MemberQualificationsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { MemberAchievements } from './member-achievements';

registerLocaleData(localeDe);

const ID = '01900000-0000-7000-8000-000000000401';
const TYPE = '01900000-0000-7000-8000-000000000402';

const qualifications: MemberQualificationsResponse = {
  items: [
    { id: '01900000-0000-7000-8000-000000000403', type: { id: TYPE, name: 'Juleica', category: 'Jugendarbeit' }, acquiredOn: '2024-03-12', validUntil: '2027-03-11', state: 'expiring' },
    { id: '01900000-0000-7000-8000-000000000404', type: { id: TYPE, name: 'Erste Hilfe', category: 'Sicherheit' }, acquiredOn: '2022-10-05', validUntil: '2024-10-05', state: 'expired' },
  ],
  types: [{ id: TYPE, name: 'Juleica', category: 'Jugendarbeit', expires: true, validityMonths: 36 }],
  today: '2026-12-01',
};
const honors: MemberHonorsResponse = {
  received: [{ id: '01900000-0000-7000-8000-000000000405', name: 'Bronzene Ehrennadel', ruleKey: 'bronze', awardedBy: 'federation', awardedOn: '2020-06-14', occasion: 'Sommerfest' }],
  upcoming: [{ ruleKey: 'silver', name: 'Silberne Ehrennadel', kind: 'mandatory', awardedBy: 'federation', reachedOn: '2030-04-01', due: false }],
  proposals: [],
  rules: [{ key: 'silver', name: 'Silberne Ehrennadel', awardedBy: 'federation' }],
  today: '2026-12-01',
};
const offices: MemberOfficesResponse = {
  items: [{ id: '01900000-0000-7000-8000-000000000406', name: 'Schriftführung', validFrom: '2023-03-18', validTo: null, current: true }],
  suggestions: ['Schriftführung'],
  today: '2026-12-01',
};
const notes: CriminalRecordNotesResponse = {
  allowed: true,
  items: [{ id: '01900000-0000-7000-8000-000000000407', inspectedOn: '2026-01-10', inspectedBy: 'Sandra Kessler', issuedOn: '2025-12-01', resubmitOn: '2030-12-01', recordedBy: 'Sandra' }],
  today: '2026-12-01',
};

async function render(criminalRecord: boolean, canWrite = true, canEditRecord = true) {
  setViewportWidth(1440);
  const responses: Array<[string, unknown]> = [
    ['/qualifications', qualifications],
    ['/honors', honors],
    ['/offices', offices],
    ['/criminal-record-notes', notes],
  ];
  const api = { get: (url: string) => of(responses.find(([suffix]) => url.endsWith(suffix))?.[1]), post: () => of(qualifications) };
  await TestBed.configureTestingModule({
    imports: [
      MemberAchievements,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: api },
      { provide: SessionStore, useValue: { can: (p: string) => (p !== 'member.criminal-record-read' || criminalRecord) && (p !== 'member.criminal-record' || canEditRecord), user: () => ({ name: 'Sandra' }) } },
      { provide: LOCALE_ID, useValue: 'de-DE' },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(MemberAchievements);
  fixture.componentRef.setInput('memberId', ID);
  fixture.componentRef.setInput('canWrite', canWrite);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('MemberAchievements (V-16, V-17, V-19, V-20)', () => {
  it('shows qualifications with their state, honors received and expected, and offices', async () => {
    const el = await render(false);
    const text = el.textContent ?? '';
    expect(text).toContain('Läuft bald ab');
    expect(text).toContain('Abgelaufen');
    expect(text).toContain('überreicht am 14.06.2020 · Sommerfest');
    expect(text).toContain('erreicht voraussichtlich am 01.04.2030');
    expect(text).toContain('seit 18.03.2023');
    expect(text).toContain('Ämter werden nur dokumentiert');
  });

  it('shows the criminal record notes only with their own permission', async () => {
    expect((await render(false)).textContent).not.toContain('Führungszeugnis');
    TestBed.resetTestingModule();
    const el = await render(true);
    expect(el.textContent).toContain('Erweitertes Führungszeugnis');
    expect(el.textContent).toContain('Sandra Kessler');
    expect(el.textContent).toContain('Einsicht hinzufügen');
    TestBed.resetTestingModule();
    const readOnly = await render(true, true, false);
    expect(readOnly.textContent).toContain('Sandra Kessler');
    expect(readOnly.textContent).not.toContain('Einsicht hinzufügen');
  });

  it('deletes an office only after confirmation (V-20)', async () => {
    const el = await render(false);
    const confirm = TestBed.inject(ConfirmService);
    const spy = vi.spyOn(confirm, 'confirmedDelete').mockResolvedValue(undefined);
    const button = el.querySelector<HTMLButtonElement>('button[aria-label="„Schriftführung“ löschen"]');
    expect(button).toBeTruthy();
    button?.click();
    expect(spy).toHaveBeenCalledWith('members.offices.removeTitle', 'members.offices.removeText', { name: 'Schriftführung' }, expect.any(Function), { success: { key: 'members.offices.removed' } });
  });

  it('hides all actions without member.write', async () => {
    const el = await render(false, false);
    const labels = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).not.toContain('Qualifikation hinzufügen');
    expect(labels).not.toContain('Amt hinzufügen');
    expect(el.querySelector('button[aria-label="„Schriftführung“ löschen"]')).toBeNull();
    expect(labels).not.toContain('Ehrung hinzufügen');
  });
});
