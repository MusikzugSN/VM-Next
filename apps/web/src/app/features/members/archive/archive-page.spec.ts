import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ArchiveResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { ArchivePage } from './archive-page';

registerLocaleData(localeDe);

const archive: ArchiveResponse = {
  items: [
    { id: '01900000-0000-7000-8000-000000000701', name: 'Ex Daten', entryDate: null, exitDate: '2023-06-30', reason: { key: 'moved', name: 'Umzug' }, ensembles: ['Hauptorchester'], reducesOn: '2033-06-30', reducedOn: null, canDelete: true },
    { id: '01900000-0000-7000-8000-000000000702', name: 'Uralt Daten', entryDate: null, exitDate: '2005-12-31', reason: null, ensembles: [], reducesOn: '2015-12-31', reducedOn: '2026-12-01', canDelete: true },
  ],
  archiveYears: 10,
  keepOffices: false,
  today: '2026-12-01',
};

describe('ArchivePage (V-23)', () => {
  it('lists exited members with their reduction date and offers reducing only before it happened', async () => {
    setViewportWidth(1440);
    const get = vi.fn(() => of(archive));
    await TestBed.configureTestingModule({
      imports: [
        ArchivePage,
        TranslocoTestingModule.forRoot({
          langs: { 'de-DE': global, 'members/de-DE': members },
          translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRouter([]), { provide: ApiClient, useValue: { get } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ArchivePage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('10 Jahre nach dem Austritt');
    expect(text).toContain('30.06.2033');
    expect(text).toContain('Reduziert am 01.12.2026');
    expect([...el.querySelectorAll('button')].filter((b) => b.textContent?.includes('Jetzt reduzieren'))).toHaveLength(1);

    (el.querySelector('input[type=checkbox]') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(get).toHaveBeenLastCalledWith(expect.stringContaining('/member-archive/list'), expect.anything(), { reducesWithinDays: 90 });
  });
});
