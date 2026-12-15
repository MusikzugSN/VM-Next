import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { NEVER } from 'rxjs';

import global from '../../../../public/translate/de-DE/global.json';
import { PrintLauncher, type PrintRequest } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { PRINT_SERVICE, type PrintServiceClient } from '../../core/print/print-service-client';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { PrintDialog } from './print-dialog';

const trumpet = { id: '0190a000-0000-7000-8000-000000000001', name: 'Trompete 1 in B', instrumentId: 'i' };
const horn = { id: '0190a000-0000-7000-8000-000000000002', name: 'Flügelhorn 1 in B', instrumentId: 'i' };
const tuba = { id: '0190a000-0000-7000-8000-000000000003', name: 'Tuba in C', instrumentId: 'b' };
const options = [
  { instrument: { id: 'i', name: 'Trompete' }, voices: [trumpet, horn] },
  { instrument: { id: 'b', name: 'Tuba' }, voices: [tuba] },
];

const service: PrintServiceClient = {
  state: async () => ({ kind: 'offline' }) as never,
  jobs: async () => [],
  submit: async () => Promise.reject(new Error('unused')),
  cancel: async () => Promise.reject(new Error('unused')),
  retry: async () => Promise.reject(new Error('unused')),
  update: async () => Promise.reject(new Error('unused')),
  seenBefore: () => false,
};

async function open(request: PrintRequest) {
  await TestBed.configureTestingModule({
    imports: [
      PrintDialog,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [
      { provide: ApiClient, useValue: { get: () => NEVER, getBlob: () => NEVER } },
      { provide: PRINT_SERVICE, useValue: service },
      { provide: VoiceContextStore, useValue: { activeVoices: signal([trumpet]), profileVoices: signal([trumpet, horn]), options: signal(options) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(PrintDialog);
  fixture.detectChanges();
  TestBed.inject(PrintLauncher).open(request);
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  return fixture;
}

const chips = () => [...document.body.querySelectorAll('button[aria-pressed]')].map((b) => [b.textContent?.trim(), b.getAttribute('aria-pressed')]);
const text = () => document.body.textContent ?? '';

describe('PrintDialog preselection (M-2, M-7, D-1)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('starts from the library without a preselected voice', async () => {
    const fixture = await open({ scope: 'folder', id: 'f1', title: 'Marschmappe', preselect: 'none' });
    expect(chips()).toEqual([
      ['Trompete 1 in B', 'false'],
      ['Flügelhorn 1 in B', 'false'],
    ]);
    expect(text()).toContain('Wähle mindestens eine Stimme.');
    [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Auswahl')?.click();
    fixture.detectChanges();
    const list = document.body.querySelector('ul[aria-label]');
    expect(list?.textContent).toContain('Wähle mindestens eine Stimme.');
  });

  it('preselects the active voices from Mein Bereich', async () => {
    await open({ scope: 'folder', id: 'f1', title: 'Marschmappe' });
    expect(chips()).toEqual([
      ['Trompete 1 in B', 'true'],
      ['Flügelhorn 1 in B', 'false'],
    ]);
  });

  it('adds a further voice from the chip picker (M-7)', async () => {
    const fixture = await open({ scope: 'folder', id: 'f1', title: 'Marschmappe' });
    const toggle = document.body.querySelector('button[aria-controls="print-voice-picker"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const picker = document.body.querySelector('#print-voice-picker') as HTMLElement;
    [...picker.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Tuba in C')?.click();
    fixture.detectChanges();
    const row = [...document.body.querySelectorAll('button[aria-pressed]')].filter((b) => !picker.contains(b));
    expect(row.map((b) => [b.textContent?.trim(), b.getAttribute('aria-pressed')])).toEqual([
      ['Trompete 1 in B', 'true'],
      ['Flügelhorn 1 in B', 'false'],
      ['Tuba in C', 'true'],
    ]);
  });
});
