import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ScoreCandidate } from '@vm-web/shared';
import { of, type Observable } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import library from '../../../../../public/translate/de-DE/library.scope.json';
import { ScorePicker, type CandidatePage, type PickedScore } from './score-picker';

const score = (id: string, title: string): ScoreCandidate => ({ id, title, composer: null, alreadyContained: false }) as ScoreCandidate;

describe('ScorePicker (N-5)', () => {
  let suggested: string;
  let fetches: number;

  async function render(add: (picked: PickedScore) => Promise<boolean> | boolean) {
    suggested = '1';
    fetches = 0;
    const fetch = (): Observable<CandidatePage> => {
      fetches++;
      return of({ items: [score('s1', 'Alte Kameraden'), score('s2', 'Florentiner Marsch')], suggestedNumber: suggested });
    };
    TestBed.configureTestingModule({
      imports: [
        ScorePicker,
        TranslocoTestingModule.forRoot({
          langs: { 'de-DE': global, 'library/de-DE': library },
          translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
          preloadLangs: true,
        }),
      ],
    });
    const fixture = TestBed.createComponent(ScorePicker);
    fixture.componentRef.setInput('fetch', fetch);
    fixture.componentRef.setInput('numbered', true);
    fixture.componentRef.setInput('add', add);
    fixture.detectChanges();
    const search = fixture.nativeElement.querySelector('input[type=search], input:not([type])') as HTMLInputElement;
    search.value = 'Marsch';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    return fixture;
  }

  async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  const numberField = (el: HTMLElement) => [...el.querySelectorAll('input')].find((i) => i.getAttribute('maxlength')) as HTMLInputElement;
  const addButtons = (el: HTMLElement) => [...el.querySelectorAll('button')].filter((b) => b.getAttribute('aria-label')?.includes('hinzufügen')) as HTMLButtonElement[];

  it('loads the next suggested number only after the piece was added, so the next click works at once', async () => {
    let finish!: (ok: boolean) => void;
    const picked: PickedScore[] = [];
    const fixture = await render((p) => {
      picked.push(p);
      return new Promise<boolean>((resolve) => (finish = resolve));
    });
    expect(numberField(fixture.nativeElement).value).toBe('1');
    const before = fetches;

    addButtons(fixture.nativeElement)[0].click();
    fixture.detectChanges();
    expect(picked).toEqual([expect.objectContaining({ number: '1' })]);
    expect(addButtons(fixture.nativeElement).every((b) => b.disabled || b.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(fetches).toBe(before);

    suggested = '2';
    finish(true);
    await settle(fixture);
    expect(fetches).toBe(before + 1);
    expect(numberField(fixture.nativeElement).value).toBe('2');
    const next = addButtons(fixture.nativeElement)[1];
    expect(next.disabled || next.getAttribute('aria-disabled') === 'true').toBe(false);
  });

  it('keeps the typed number and does not reload when adding failed', async () => {
    const fixture = await render(async () => false);
    const field = numberField(fixture.nativeElement);
    field.value = '7a';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const before = fetches;
    addButtons(fixture.nativeElement)[0].click();
    await settle(fixture);
    expect(fetches).toBe(before);
    expect(numberField(fixture.nativeElement).value).toBe('7a');
  });
});
