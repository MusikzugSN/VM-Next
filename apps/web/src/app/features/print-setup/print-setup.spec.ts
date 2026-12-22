import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { NEVER, of, throwError, type Observable } from 'rxjs';

import global from '../../../../public/translate/de-DE/global.json';
import print from '../../../../public/translate/de-DE/print.scope.json';
import { ActionRunner, ConfirmService } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { LineupEditor } from './lineup-editor';
import { PrintRulesEditor } from './print-rules-editor';
import { PrintSetupEnsemblePage } from './print-setup-ensemble-page';
import { PrintSetupPage } from './print-setup-page';

const orchestra = { id: '0190a000-0000-7000-8000-000000000e01', name: 'Blasorchester' };
const youth = { id: '0190a000-0000-7000-8000-000000000e02', name: 'Jugendorchester' };
const transloco = TranslocoTestingModule.forRoot({
  langs: { 'de-DE': global, 'print/de-DE': print },
  translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
  preloadLangs: true,
});

async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('PrintRulesEditor (D-6)', () => {
  const runOnce = vi.fn(async (request: () => unknown) => (await (request() as { toPromise?: () => unknown }), true));
  const postVoid = vi.fn<(...args: unknown[]) => Observable<unknown>>();
  const rules = {
    own: true,
    inheritedFrom: null,
    rules: [
      { fromPages: 1, mode: 'simplex', paper: 'a4' },
      { fromPages: 3, mode: 'duplex', paper: 'a3' },
    ],
  };

  let loaded: typeof rules;

  async function render(canEdit: boolean) {
    TestBed.configureTestingModule({
      imports: [PrintRulesEditor, transloco],
      providers: [
        { provide: ApiClient, useValue: { get: () => of(loaded), postVoid } },
        { provide: ActionRunner, useValue: { runOnce } },
      ],
    });
    const fixture = TestBed.createComponent(PrintRulesEditor);
    fixture.componentRef.setInput('ensembleId', orchestra.id);
    fixture.componentRef.setInput('ensembleName', orchestra.name);
    fixture.componentRef.setInput('canEdit', canEdit);
    await settle(fixture);
    return fixture;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    loaded = rules;
    postVoid.mockImplementation(() => of(undefined));
  });

  it('adopts inherited rules unchanged', async () => {
    loaded = { ...rules, own: false };
    const fixture = await render(true);
    const button = [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('Eigene Regeln anlegen'));
    runOnce.mockImplementationOnce(async (request) => (request(), true));
    button.click();
    await settle(fixture);
    expect(postVoid.mock.calls).toEqual([[expect.stringMatching(/set-print-rules$/), { rules: rules.rules }]]);
  });

  it.each([false, true])('inherits again when the first change is reverted (after a failed adoption: %s)', async (failedBefore) => {
    loaded = { ...rules, own: false };
    postVoid.mockImplementation((url, body) => {
      const own = String(url).endsWith('/set-print-rules');
      loaded = { ...rules, own, rules: own ? (body as typeof rules).rules : rules.rules };
      return of(undefined);
    });
    const fixture = await render(true);
    if (failedBefore) {
      runOnce.mockResolvedValueOnce(undefined as never);
      [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('Eigene Regeln anlegen'))?.click();
      await settle(fixture);
    }
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = 'duplex';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(fixture);
    [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('rückgängig'))?.click();
    await settle(fixture);
    expect(postVoid.mock.calls.map(([url]) => String(url).split('/').at(-1))).toEqual(['set-print-rules', 'reset-print-rules']);
  });

  it('shows the paper of each rule in the example', async () => {
    const fixture = await render(false);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2 Seiten → 2 Blätter, Einseitig, A4');
    expect(text).toContain('3 Seiten → 2 Blätter, Beidseitig, A3');
    expect(fixture.nativeElement.querySelector('select')).toBeNull();
  });

  it('saves the chosen paper', async () => {
    const fixture = await render(true);
    const papers = [...fixture.nativeElement.querySelectorAll('select')].filter((s: HTMLSelectElement) => s.getAttribute('aria-label')?.startsWith('Papier')) as HTMLSelectElement[];
    expect(papers.map((s) => s.value)).toEqual(['a4', 'a3']);
    papers[0].value = 'a3';
    papers[0].dispatchEvent(new Event('change', { bubbles: true }));
    await settle(fixture);
    expect(postVoid).toHaveBeenCalledWith(`/internal/v1/system/ensembles/${orchestra.id}/set-print-rules`, {
      rules: [
        { fromPages: 1, mode: 'simplex', paper: 'a3' },
        { fromPages: 3, mode: 'duplex', paper: 'a3' },
      ],
    });
    expect(fixture.nativeElement.textContent).toContain('Alle Änderungen sind gespeichert.');
  });

  it('does not save overlapping rules and explains why', async () => {
    const fixture = await render(true);
    const from = fixture.nativeElement.querySelector('input[type="number"]') as HTMLInputElement;
    from.value = '1';
    from.dispatchEvent(new Event('change', { bubbles: true }));
    from.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await settle(fixture);
    expect(postVoid).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });
});

describe('LineupEditor (S-2)', () => {
  const voices = [{ id: 'v1', name: 'Flügelhorn 1' }, { id: 'v2', name: 'Flügelhorn 2' }];
  const postVoid = vi.fn(() => of(undefined));

  async function render(lineup: Observable<unknown>, loads = true, extra: { options?: unknown[]; mayApply?: boolean } = {}) {
    TestBed.configureTestingModule({
      imports: [LineupEditor, transloco],
      providers: [
        { provide: ApiClient, useValue: { get: () => lineup, postVoid, post: () => of({ instruments: 0, voices: 0, lineup: 0 }) } },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
        { provide: VoiceContextStore, useValue: { options: () => extra.options ?? [{ instrument: { id: 'i1', name: 'Flügelhorn' }, voices }], reloadOptions: () => undefined } },
        { provide: SessionStore, useValue: { can: () => extra.mayApply ?? false } },
      ],
    });
    const fixture = TestBed.createComponent(LineupEditor);
    fixture.componentRef.setInput('ensembleId', orchestra.id);
    fixture.componentRef.setInput('canEdit', true);
    if (loads) await settle(fixture);
    else fixture.detectChanges();
    return fixture;
  }

  it('saves each choice together with the saved voices', async () => {
    const fixture = await render(of({ voices: [{ id: 'v1', copies: 2 }] }));
    (fixture.nativeElement.querySelectorAll('input[type="checkbox"]')[1] as HTMLInputElement).click();
    await settle(fixture);
    expect(postVoid).toHaveBeenCalledWith(expect.stringContaining(orchestra.id), { voices: [{ voiceId: 'v1', copies: 2 }, { voiceId: 'v2', copies: 1 }] });
  });

  it('shows a lineup that arrives before the list of voices', async () => {
    const fixture = await render(of({ voices: [{ id: 'v1', copies: 2 }] }), true, { options: [] });
    expect(fixture.componentInstance['draft']().get('v1')).toBe(2);
  });

  it('drops a failed change before it applies the template', async () => {
    const fixture = await render(of({ voices: [{ id: 'v1', copies: 2 }] }), true, { mayApply: true });
    postVoid.mockImplementationOnce(() => throwError(() => new Error('offline')));
    fixture.componentInstance['toggleInstrument'](voices);
    await settle(fixture);
    expect(fixture.componentInstance['form'].status()).toBe('error');
    await fixture.componentInstance['applyTemplate']();
    await settle(fixture);
    expect([...fixture.componentInstance['draft']()]).toEqual([['v1', 2]]);
    expect(fixture.componentInstance['form'].status()).toBe('idle');
  });

  it('offers nothing to change while the lineup is unknown', async () => {
    const fixture = await render(NEVER, false);
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });
});

describe('PrintSetupPage (D-6, R-7)', () => {
  async function render(items: (typeof orchestra)[]) {
    TestBed.configureTestingModule({
      imports: [PrintSetupPage, transloco],
      providers: [provideRouter([]), { provide: ApiClient, useValue: { get: () => of({ items }) } }],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PrintSetupPage);
    await settle(fixture);
    return { fixture, navigate };
  }

  it('opens the only ensemble directly', async () => {
    const { navigate } = await render([orchestra]);
    expect(navigate).toHaveBeenCalledWith(`/library/print-setup/${orchestra.id}`, { replaceUrl: true });
  });

  it('lets the person choose between several ensembles', async () => {
    const { fixture, navigate } = await render([orchestra, youth]);
    const links = [...fixture.nativeElement.querySelectorAll('a')].map((a: HTMLAnchorElement) => a.getAttribute('href'));
    expect(links).toEqual([`/library/print-setup/${orchestra.id}`, `/library/print-setup/${youth.id}`]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('explains when there is nothing to maintain', async () => {
    const { fixture } = await render([]);
    expect(fixture.nativeElement.textContent).toContain('Du darfst für kein Ensemble Druckregeln pflegen.');
  });
});

describe('PrintSetupEnsemblePage (D-6, R-7)', () => {
  it('lets librarians with the print setup right edit the rules', async () => {
    const can = vi.fn((permission: string, ensembleId?: string) => permission === 'ensemble.print-setup' && ensembleId === orchestra.id);
    TestBed.configureTestingModule({
      imports: [PrintSetupEnsemblePage, transloco],
      providers: [provideRouter([]), { provide: ApiClient, useValue: { get: () => of({ items: [orchestra, youth] }) } }, { provide: SessionStore, useValue: { can } }],
    });
    TestBed.overrideComponent(PrintSetupEnsemblePage, { set: { template: '', templateUrl: undefined, imports: [] } });
    const fixture = TestBed.createComponent(PrintSetupEnsemblePage);
    fixture.componentRef.setInput('ensembleId', orchestra.id);
    await settle(fixture);
    const page = fixture.componentInstance as unknown as { canEdit(): boolean; ensembleName(): string; showBack(): boolean };
    expect(page.canEdit()).toBe(true);
    expect(page.ensembleName()).toBe('Blasorchester');
    expect(page.showBack()).toBe(true);
  });
});
