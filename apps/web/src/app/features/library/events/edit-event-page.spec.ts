import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, Subject, throwError, type Observable } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import library from '../../../../../public/translate/de-DE/library.scope.json';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import { SessionStore } from '../../../core/auth/session.store';
import { AUTO_SAVE_DELAY_MS } from '../../../core/forms/auto-save';
import { EditEventPage } from './edit-event-page';

const EVENT_ID = '0190a000-0000-7000-8000-000000000001';
const piece = (n: number) => ({ scoreId: `s${n}`, title: `Stück ${n}`, composer: null });

describe('EditEventPage (N-5, N-15, N-16)', () => {
  const dismissUndo = vi.fn();
  const notify = vi.fn<(...args: unknown[]) => typeof dismissUndo>(() => dismissUndo);
  let respond: () => Observable<unknown>;
  const postVoid = vi.fn<(...args: unknown[]) => ReturnType<typeof respond>>(() => respond());

  async function render(count: number, setlist: Observable<unknown> = of({ items: Array.from({ length: count }, (_, i) => piece(i + 1)), nextCursor: null })) {
    TestBed.configureTestingModule({
      imports: [EditEventPage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'library/de-DE': library }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [
        provideRouter([]),
        {
          provide: ApiClient,
          useValue: { postVoid, get: (url: string) => (url.endsWith('/setlist') ? setlist : of({ id: EVENT_ID, name: 'Konzert', date: '2026-05-01', showInMyArea: false, ensemble: { id: 'e1', name: 'Blasorchester' } })) },
        },
        { provide: ActionRunner, useValue: { notify, runOnce: vi.fn() } },
        { provide: SessionStore, useValue: { can: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(EditEventPage);
    fixture.componentRef.setInput('eventId', EVENT_ID);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (label: string) => {
      [...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label)?.click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, click };
  }

  const sentOrders = () => postVoid.mock.calls.filter(([url]) => String(url).endsWith('set-setlist')).map(([, body]) => (body as { scoreIds: string[] }).scoreIds);

  beforeEach(() => {
    vi.clearAllMocks();
    respond = () => of(undefined);
  });

  it.each([
    [0, '0 Stücke in der Setlist'],
    [1, '1 Stück in der Setlist'],
    [2, '2 Stücke in der Setlist'],
  ])('counts %i pieces in words', async (count, text) => {
    const { el } = await render(count);
    expect(el.textContent).toContain(text);
  });

  it('saves a removal at once and puts the piece back on undo', async () => {
    const { click } = await render(3);
    await click('Stück 2 aus der Setlist entfernen');
    expect(sentOrders()).toEqual([['s1', 's3']]);
    (notify.mock.calls[0][2] as () => void)();
    expect(sentOrders().at(-1)).toEqual(['s1', 's2', 's3']);
  });

  it('takes the undo away when the page is left', async () => {
    const { fixture, click } = await render(2);
    await click('Stück 2 aus der Setlist entfernen');
    expect(dismissUndo).not.toHaveBeenCalled();
    fixture.destroy();
    expect(dismissUndo).toHaveBeenCalledOnce();
  });

  it('sends the last order when pieces move faster than the server answers', async () => {
    const answers: Subject<unknown>[] = [];
    respond = () => {
      const answer = new Subject<unknown>();
      answers.push(answer);
      return answer;
    };
    const { click, fixture } = await render(3);
    await click('„Stück 3“ nach oben');
    await click('„Stück 3“ nach oben');
    expect(sentOrders()).toEqual([['s1', 's3', 's2']]);
    answers[0].next(undefined);
    await fixture.whenStable();
    expect(sentOrders()).toEqual([
      ['s1', 's3', 's2'],
      ['s3', 's1', 's2'],
    ]);
  });

  it('keeps the new order and offers a retry when saving fails', async () => {
    respond = () => throwError(() => new ApiProblem(503, 'network-error'));
    const { el, click } = await render(2);
    await click('„Stück 2“ nach oben');
    expect([...el.querySelectorAll('ol a')].map((a) => a.textContent)).toEqual(['Stück 2', 'Stück 1']);
    respond = () => of(undefined);
    await click('Erneut versuchen');
    expect(sentOrders()).toHaveLength(2);
    expect(el.textContent).toContain('Alle Änderungen sind gespeichert.');
  });

  it('does not allow changes when the setlist could not be loaded', async () => {
    const { el } = await render(0, throwError(() => new ApiProblem(503, 'network-error')));
    expect(el.querySelector('vm-section-problem')).not.toBeNull();
    expect(el.textContent).not.toContain('Stück hinzufügen');
  });

  it('keeps an empty name at the field and does not send it', async () => {
    const { el, fixture } = await render(0);
    const name = el.querySelector('input[type="text"]') as HTMLInputElement;
    vi.useFakeTimers();
    name.value = '';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(AUTO_SAVE_DELAY_MS);
    vi.useRealTimers();
    fixture.detectChanges();
    expect(postVoid).not.toHaveBeenCalled();
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(el.textContent).toContain('Dieses Feld ist ein Pflichtfeld.');
  });
});
