import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';

import global from '../../../../public/translate/de-DE/global.json';
import print from '../../../../public/translate/de-DE/print.scope.json';
import { ActionRunner } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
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
  const postVoid = vi.fn(() => of(undefined));
  const rules = {
    own: true,
    inheritedFrom: null,
    rules: [
      { fromPages: 1, mode: 'simplex', paper: 'a4' },
      { fromPages: 3, mode: 'duplex', paper: 'a3' },
    ],
  };

  async function render(canEdit: boolean) {
    TestBed.configureTestingModule({
      imports: [PrintRulesEditor, transloco],
      providers: [
        { provide: ApiClient, useValue: { get: () => of(rules), postVoid } },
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

  beforeEach(() => vi.clearAllMocks());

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
    papers[0].dispatchEvent(new Event('change'));
    await settle(fixture);
    const save = [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.trim() === 'Speichern') as HTMLButtonElement;
    save.click();
    await settle(fixture);
    expect(postVoid).toHaveBeenCalledWith(`/internal/v1/system/ensembles/${orchestra.id}/set-print-rules`, {
      rules: [
        { fromPages: 1, mode: 'simplex', paper: 'a3' },
        { fromPages: 3, mode: 'duplex', paper: 'a3' },
      ],
    });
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
