import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ExitPreviewResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ANNA } from '../membership/membership-fixture';
import { ExitDialog } from './exit-dialog';

registerLocaleData(localeDe);

const preview: ExitPreviewResponse = {
  today: '2026-12-12',
  noticeDate: '2026-12-12',
  earliestExitDate: '2027-03-31',
  minExitDate: '2020-01-01',
  notice: { amount: 6, unit: 'weeks', until: 'quarter-end' },
  reasons: [
    { key: 'relocation', name: 'Umzug', requiresNotice: true },
    { key: 'deceased', name: 'Verstorben', requiresNotice: false },
  ],
  account: { status: 'none', name: null },
  alreadyExited: false,
};

async function openDialog() {
  const post = vi.fn(() => of({}));
  const get = vi.fn<(...args: unknown[]) => unknown>(() => of(preview));
  await TestBed.configureTestingModule({
    imports: [
      ExitDialog,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: { get, post } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(ExitDialog);
  fixture.componentRef.setInput('memberId', ANNA);
  fixture.componentRef.setInput('name', 'Anna Becker');
  fixture.componentRef.setInput('open', true);
  await fixture.whenStable();
  const choose = async (key: string) => {
    const select = document.querySelector('select') as HTMLSelectElement;
    select.value = key;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  const dates = () => [...document.querySelectorAll<HTMLInputElement>('input[type=date]')];
  return { fixture, get, post, choose, dates };
}

describe('ExitDialog (V-6)', () => {
  it('asks for notice and proposes the earliest date', async () => {
    const { choose, dates } = await openDialog();
    await choose('relocation');
    expect(dates().map((d) => d.value)).toEqual(['2026-12-12', '2027-03-31']);
  });

  it('asks only for the date of death and sends no notice', async () => {
    const { fixture, post, choose, dates } = await openDialog();
    await choose('deceased');
    expect(dates()).toHaveLength(1);
    expect(dates()[0].value).toBe('');
    expect(document.body.textContent).toContain('Verstorben am');
    dates()[0].value = '2026-12-01';
    dates()[0].dispatchEvent(new Event('change'));
    await fixture.whenStable();
    document.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ noticeDate: null, exitDate: '2026-12-01', reasonKey: 'deceased', deviationReason: null }), expect.anything());
  });

  it('asks for the reasons that apply on the exit date', async () => {
    const { fixture, get, choose, dates } = await openDialog();
    await choose('relocation');
    dates()[1].value = '2027-06-30';
    dates()[1].dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(get).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), { noticeDate: '2026-12-12', exitDate: '2027-06-30' });
    });
  });

  it('leaves the exit date empty while it is typed again', async () => {
    const { fixture, get, choose, dates } = await openDialog();
    await choose('relocation');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(get).toHaveBeenLastCalledWith(expect.any(String), expect.anything(), { noticeDate: '2026-12-12', exitDate: '2027-03-31' });
    });
    const before = get.mock.calls.length;
    dates()[1].value = '';
    dates()[1].dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(get.mock.calls.length).toBeGreaterThan(before);
    });
    await fixture.whenStable();
    expect(dates()[1].value).toBe('');
  });

  it('restores the proposal when a reason with notice is chosen again', async () => {
    const { choose, dates } = await openDialog();
    await choose('deceased');
    await choose('relocation');
    expect(dates()[1].value).toBe('2027-03-31');
  });
});
