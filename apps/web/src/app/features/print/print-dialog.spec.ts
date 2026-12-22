import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { NEVER, of } from 'rxjs';

import global from '../../../../public/translate/de-DE/global.json';
import { setViewportWidth } from '../../../test-setup';
import { PrintLauncher, type PrintRequest } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { PRINT_SERVICE, type PrintServiceClient } from '../../core/print/print-service-client';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { PrintDialog } from './print-dialog';

registerLocaleData(localeDe);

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
  submitJob: async () => Promise.reject(new Error('unused')),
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
      { provide: SessionStore, useValue: { can: () => false } },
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
    expect(document.getElementById('print-no-voice')).toBeNull();
    [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Auswahl')?.click();
    fixture.detectChanges();
    const list = document.body.querySelector('ul[aria-label]');
    expect(list?.textContent).toContain('Wähle mindestens eine Stimme.');
  });

  it('keeps „Drucken“ enabled without a voice and leads to the voice choice on click', async () => {
    const fixture = await open({ scope: 'folder', id: 'f1', title: 'Marschmappe', preselect: 'none' });
    const print = [...document.body.querySelectorAll<HTMLButtonElement>('vm-dialog-footer button')].at(-1);
    expect(print?.textContent?.trim()).toBe('Drucken');
    expect(print?.disabled).toBe(false);
    expect(print?.getAttribute('aria-disabled')).not.toBe('true');
    expect(document.getElementById('print-no-voice')).toBeNull();
    print?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const error = document.getElementById('print-no-voice');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(document.activeElement?.id).toBe('print-voice-add');
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe('print-no-voice');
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

describe('PrintDialog print jobs per piece (D-1, D-2, D-3)', () => {
  const voice = trumpet;
  const piece = (index: number, title: string) => ({ kind: 'piece' as const, index, scoreId: `0190a000-0000-7000-8000-00000000010${index}`, number: String(index + 1), title, voice, pages: 2, mode: 'duplex' as const, paper: 'a4' as const, copies: 1 });
  const job = { token: 'T'.repeat(43), layout: 'standard' as const, expiresAt: '2026-12-15T10:00:00.000Z', documents: [piece(0, 'Alte Kameraden'), piece(1, 'Böhmischer Traum')] };
  const plan = (route: 'browser' | 'print-service', canEditSetup = false) => ({
    totalPages: 4,
    pageLimit: 3,
    route,
    layout: 'standard' as const,
    march: null,
    rules: { source: null, items: [{ fromPages: 1, mode: 'duplex' as const, paper: 'a4' as const }] },
    canEditSetup,
    setupEnsembleId: canEditSetup ? '0190a000-0000-7000-8000-000000000e01' : null,
    lineup: null as null | { ensemble: { id: string; name: string }; voices: { voice: typeof voice; copies: number }[] },
    documents: job.documents.map((d) => ({ scoreId: d.scoreId, number: d.number, title: d.title, voice, kind: 'own' as const, pages: 2, mode: 'duplex' as const, paper: 'a4' as const, sheets: 1, cards: 1, copies: 1 })),
    missing: [],
  });

  const marchPlan = (route: 'browser' | 'print-service') => ({
    ...plan(route),
    documents: plan(route).documents.map((d) => ({ ...d, mode: 'simplex' as const, cards: 2 })),
    totalPages: 2,
    layout: 'march' as const,
    march: { cards: 4, sheets: 2, blocks: 1, card: { widthMm: 175, heightMm: 125 } },
  });
  const marchJob = {
    token: 'M'.repeat(43),
    layout: 'march' as const,
    expiresAt: '2026-12-15T10:00:00.000Z',
    documents: [{ kind: 'march-block' as const, index: 0, block: 1, firstSheet: 1, lastSheet: 2, cards: 4, pages: 2, mode: 'simplex' as const, paper: 'a4' as const, copies: 1 }],
  };

  const lineupPlan = (route: 'browser' | 'print-service', copies: number) => ({
    ...plan(route),
    lineup: { ensemble: { id: '0190a000-0000-7000-8000-000000000e01', name: 'Hauptorchester' }, voices: [{ voice, copies: 2 }] },
    documents: plan(route).documents.map((d) => ({ ...d, copies })),
  });

  let posts: string[];
  let withoutPages = false;
  let queries: Record<string, unknown>[];
  let submitted: unknown[];
  let tabs: { location: { href: string }; close: () => void }[];

  async function openWith(route: 'browser' | 'print-service', width: number, canEditSetup = false) {
    setViewportWidth(width);
    posts = [];
    queries = [];
    submitted = [];
    tabs = [];
    vi.spyOn(window, 'open').mockImplementation(() => {
      const tab = { location: { href: '' }, close: () => undefined };
      tabs.push(tab);
      return tab as unknown as Window;
    });
    URL.createObjectURL = () => 'blob:piece';
    URL.revokeObjectURL = () => undefined;
    const api = {
      get: (_url: string, _schema: unknown, query?: { layout?: string; voiceSet?: string; copies?: string[] }) => {
        queries.push({ ...query });
        if (query?.voiceSet === 'lineup') return of(lineupPlan(route, Number(query.copies?.[0]?.split(':')[1] ?? 2)));
        if (withoutPages) return of({ ...plan(route), totalPages: 0, documents: [] });
        return of(query?.layout === 'march' ? marchPlan(route) : plan(route, canEditSetup));
      },
      post: (url: string, body?: { layout?: string }) => (posts.push(url), of(body?.layout === 'march' ? marchJob : job)),
      postVoid: (url: string) => (posts.push(url), of(undefined)),
      getBlob: () => of(new Blob(['%PDF-'], { type: 'application/pdf' })),
    };
    const ready: PrintServiceClient = {
      ...service,
      state: async () => ({ kind: 'ready', status: { version: '2.0.0', contracts: [1, 2], printers: [{ id: 'hp', name: 'HP', isDefault: true }] } }),
      submitJob: async (request) => (submitted.push(request), Promise.reject(new Error('stop'))),
      seenBefore: () => true,
    };
    await TestBed.configureTestingModule({
      imports: [
        PrintDialog,
        TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true }),
      ],
      providers: [
        provideRouter([]),
        { provide: LOCALE_ID, useValue: 'de-DE' },
        { provide: ApiClient, useValue: api },
        { provide: PRINT_SERVICE, useValue: ready },
        { provide: VoiceContextStore, useValue: { activeVoices: signal([trumpet]), profileVoices: signal([trumpet]), options: signal(options) } },
        { provide: SessionStore, useValue: { can: () => true } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PrintDialog);
    fixture.detectChanges();
    TestBed.inject(PrintLauncher).open({ scope: 'folder', id: 'f1', title: 'Marschmappe' });
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
    return fixture;
  }

  const settle = async (fixture: { detectChanges(): void }) => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };
  const button = (label: string) => [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    setViewportWidth(1280);
    withoutPages = false;
  });

  it('explains a selection without uploaded sheets instead of starting an empty print job', async () => {
    withoutPages = true;
    const fixture = await openWith('browser', 390);
    expect(text()).toContain('Für diese Auswahl sind keine Noten hochgeladen. Wähle andere Stimmen oder lade die Noten hoch.');
    const main = button('Drucken');
    expect(main?.disabled || main?.getAttribute('aria-disabled') === 'true').toBe(true);
    main?.click();
    await settle(fixture);
    expect(posts).toEqual([]);
  });

  it('opens every piece on its own on phones and closes the print job afterwards', async () => {
    const fixture = await openWith('browser', 390);
    button('PDF öffnen')?.click();
    await settle(fixture);
    expect(posts).toEqual(['/internal/v1/print/print-job']);
    expect(text()).toContain('Der Auftrag hat 2 Stücke. Öffne jedes einzeln.');
    const openButtons = [...document.body.querySelectorAll('ul[aria-label="Stücke des Druckauftrags"] button')] as HTMLButtonElement[];
    expect(openButtons).toHaveLength(2);
    openButtons[0].click();
    await settle(fixture);
    expect(tabs.at(-1)?.location.href).toBe('blob:piece');
    expect(document.body.querySelector('ul[aria-label="Stücke des Druckauftrags"] li')?.textContent).toContain('Geöffnet');
    button('Schließen')?.click();
    await settle(fixture);
    expect(posts.at(-1)).toBe(`/internal/v1/print/print-job/${job.token}/close`);
  });

  it('links to the print setup only for people who may edit it (D-6)', async () => {
    const fixture = await openWith('print-service', 1280, true);
    const link = [...document.body.querySelectorAll('a')].find((a) => a.textContent?.trim() === 'Druck & Besetzung bearbeiten');
    expect(link?.getAttribute('href')).toBe('/library/print-setup/0190a000-0000-7000-8000-000000000e01');
    expect(document.body.textContent).toContain('1 Blatt beidseitig, A4');
    button('An Druckservice senden')?.click();
    await settle(fixture);
  });

  it('hides the print setup link without the right (D-6)', async () => {
    const fixture = await openWith('print-service', 1280);
    expect(document.body.textContent).not.toContain('Druck & Besetzung bearbeiten');
    button('An Druckservice senden')?.click();
    await settle(fixture);
  });

  it('offers the browser next to a running print service, only for this job (D-3)', async () => {
    const fixture = await openWith('browser', 1280);
    expect(button('An Druckservice senden')).toBeTruthy();
    button('Im Browser drucken')?.click();
    await settle(fixture);
    expect(posts).toEqual(['/internal/v1/print/print-job']);
    expect(submitted).toEqual([]);
    expect(text()).toContain('Der Auftrag hat 2 Stücke.');
  });

  it('sends the pieces of a print job to the print service by token', async () => {
    const fixture = await openWith('print-service', 1280);
    button('An Druckservice senden')?.click();
    await settle(fixture);
    expect(submitted).toEqual([
      {
        contract: 2,
        token: job.token,
        source: { kind: 'folder', title: 'Marschmappe', voices: ['Trompete 1 in B'] },
        printerId: 'hp',
        documents: [
          { index: 0, title: '1 – Alte Kameraden – Trompete 1 in B', pages: 2, copies: 1 },
          { index: 1, title: '2 – Böhmischer Traum – Trompete 1 in B', pages: 2, copies: 1 },
        ],
      },
    ]);
  });

  it('prints the complete set of the lineup with copies changed only for this print (D-9)', async () => {
    const fixture = await openWith('print-service', 1280);
    const radio = [...document.body.querySelectorAll('[role=radio]')].find((b) => b.textContent?.trim() === 'Kompletter Satz') as HTMLElement;
    radio.click();
    await settle(fixture);
    expect(queries.at(-1)).toMatchObject({ voiceSet: 'lineup', copies: [] });
    expect(queries.at(-1)).not.toHaveProperty('voiceId');
    const input = document.body.querySelector('input[aria-label="Exemplare für Trompete 1 in B"]') as HTMLInputElement;
    expect(input.value).toBe('2');
    input.value = '3';
    input.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(queries.at(-1)).toMatchObject({ voiceSet: 'lineup', copies: [`${voice.id}:3`] });
    expect(text().replace(/\s+/g, ' ')).toContain('Trompete 1 in B · 3 Exemplare');
    button('An Druckservice senden')?.click();
    await settle(fixture);
    expect(submitted).toEqual([expect.objectContaining({ source: { kind: 'folder', title: 'Marschmappe', voices: ['Kompletter Satz Hauptorchester'] } })]);
  });

  it('prints a march book in cut-and-stack blocks when chosen in the dialog (D-8)', async () => {
    const fixture = await openWith('print-service', 1280);
    const toggle = [...document.body.querySelectorAll('label')].find((l) => l.textContent?.includes('Als Marschbuch drucken'));
    (toggle?.querySelector('[role=switch]') as HTMLElement).click();
    await settle(fixture);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Marschbuch: 4 Karten auf 2 Blätter');
    expect(text).toContain('17,5 × 12,5 cm');
    expect(text).toContain('2 Seiten → 2 Karten');
    button('An Druckservice senden')?.click();
    await settle(fixture);
    expect(submitted).toEqual([
      expect.objectContaining({ token: marchJob.token, documents: [{ index: 0, title: 'Marschbuch, Blätter 1–2', pages: 2, copies: 1 }] }),
    ]);
  });
});
