import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { Subject, throwError, type Observable } from 'rxjs';

import { ConfirmService } from '../actions/action-runner';
import { ApiProblem } from '../api/api-problem';
import { AUTO_SAVE_DELAY_MS, autoSave, type AutoSave } from './auto-save';
import { LOAD_CONFIRM_SERVICE, PendingChanges } from './pending-changes';

interface Draft {
  name: string;
}
type Body = { name: string };

describe('autoSave', () => {
  const confirm = vi.fn();
  const loadConfirmService = vi.fn();
  let answers: Subject<string>[];
  let respond: () => Observable<string>;
  const save = vi.fn<(body: Body) => Observable<string>>(() => respond());
  const saved = vi.fn();
  let form: AutoSave<Draft, Body, string>;

  const configure = () => {
    TestBed.configureTestingModule({ providers: [{ provide: ConfirmService, useValue: { confirm } }, { provide: LOAD_CONFIRM_SERVICE, useValue: loadConfirmService }, { provide: TranslocoService, useValue: { translate: (key: string) => key } }] });
    form = TestBed.runInInjectionContext(() => autoSave({ initial: { name: '' }, body: ({ name }: Draft) => (name.trim() ? { name: name.trim() } : null), save, saved }));
    form.load({ name: 'Marsch' });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    loadConfirmService.mockResolvedValue(ConfirmService);
    answers = [];
    respond = () => {
      const answer = new Subject<string>();
      answers.push(answer);
      return answer;
    };
    configure();
  });

  afterEach(() => vi.useRealTimers());

  const type = (name: string) => form.set({ name });
  const wait = (ms = AUTO_SAVE_DELAY_MS) => vi.advanceTimersByTimeAsync(ms);
  async function answer(index: number): Promise<void> {
    answers[index].next('ok');
    await wait(0);
  }

  it('waits until the typing stops and saves once', async () => {
    type('Marsch 1');
    await wait(AUTO_SAVE_DELAY_MS - 1);
    type('Marsch 12');
    await wait(AUTO_SAVE_DELAY_MS - 1);
    expect(save).not.toHaveBeenCalled();
    expect(form.status()).toBe('dirty');
    await wait(1);
    expect(form.status()).toBe('saving');
    await answer(0);
    expect(form.status()).toBe('saved');
    expect(save.mock.calls).toEqual([[{ name: 'Marsch 12' }]]);
    expect(form.pending()).toBe(false);
  });

  it('ends as saved when a change during the request is undone', async () => {
    form.set({ name: 'Polka' }, 'now');
    type('Polka 1');
    type('Polka');
    await answer(0);
    expect(form.status()).toBe('saved');
    await wait();
    expect(form.status()).toBe('saved');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('never sends two requests at once and keeps what was typed meanwhile', async () => {
    form.set({ name: 'A' }, 'now');
    form.set({ name: 'B' }, 'now');
    form.set({ name: 'C' }, 'now');
    expect(save).toHaveBeenCalledTimes(1);
    await answer(0);
    expect(save.mock.calls).toEqual([[{ name: 'A' }], [{ name: 'C' }]]);
    await answer(1);
    expect(form.draft()).toEqual({ name: 'C' });
    expect(form.status()).toBe('saved');
  });

  it('waits again when the person still types after the answer', async () => {
    form.set({ name: 'A' }, 'now');
    type('AB');
    await answer(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(form.status()).toBe('dirty');
    await wait();
    expect(save).toHaveBeenLastCalledWith({ name: 'AB' });
  });

  it('does not send invalid input and recovers once it is valid', async () => {
    type(' ');
    await wait();
    expect(form.status()).toBe('invalid');
    expect(save).not.toHaveBeenCalled();
    type('Polka');
    expect(form.status()).toBe('dirty');
    await wait();
    expect(save).toHaveBeenCalledWith({ name: 'Polka' });
  });

  it('does not save when the old value is back', async () => {
    type('Marschx');
    type('Marsch');
    await wait();
    expect(save).not.toHaveBeenCalled();
    expect(form.pending()).toBe(false);
  });

  it('keeps the input after a failure and saves only on retry', async () => {
    respond = () => throwError(() => new ApiProblem(503, 'network-error'));
    form.set({ name: 'Polka' }, 'now');
    await wait(AUTO_SAVE_DELAY_MS * 5);
    expect(form.status()).toBe('error');
    expect(form.errorKey()).toBe('errors.network-error');
    expect(form.draft()).toEqual({ name: 'Polka' });
    expect(save).toHaveBeenCalledTimes(1);
    form.retry();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('sends what was typed during a failing request', async () => {
    form.set({ name: 'Polka' }, 'now');
    await wait(0);
    type('Polka 2');
    answers[0].error(new ApiProblem(503, 'internal-error'));
    await wait(0);
    expect(form.status()).toBe('dirty');
    await wait();
    await answer(1);
    expect(save.mock.calls).toEqual([[{ name: 'Polka' }], [{ name: 'Polka 2' }]]);
    expect(form.status()).toBe('saved');
  });

  it.each(['answers', 'fails'])('sends nothing more after a discard when the running request %s', async (outcome) => {
    form.set({ name: 'Polka' }, 'now');
    await wait(0);
    form.discard();
    const left = form.settle();
    if (outcome === 'answers') await answer(0);
    else answers[0].error(new ApiProblem(404, 'not-found'));
    expect(await left).toBe(true);
    await wait(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(form.pending()).toBe(false);
    expect(form.draft()).toEqual({ name: outcome === 'answers' ? 'Polka' : 'Marsch' });
  });

  it('shows validation errors of the API at the fields', async () => {
    respond = () => throwError(() => new ApiProblem(422, 'validation-failed', [{ path: '/body/name', code: 'too_big' }]));
    form.set({ name: 'Polka' }, 'now');
    await wait(0);
    expect(form.status()).toBe('invalid');
    expect(form.fieldErrors()).toEqual({ name: 'too_big' });
  });

  it('does not touch the typed text when the server returns the same value', async () => {
    form.set({ name: 'Polka ' }, 'now');
    await answer(0);
    form.load({ name: 'Polka' });
    expect(form.draft()).toEqual({ name: 'Polka ' });
    expect(form.canRevert()).toBe(true);
    form.revert();
    expect(save).toHaveBeenLastCalledWith({ name: 'Marsch' });
  });

  it('saves open changes when the component goes away, without calling back', async () => {
    type('Polka');
    form.destroy();
    expect(save).toHaveBeenCalledWith({ name: 'Polka' });
    await answer(0);
    expect(saved).not.toHaveBeenCalled();
  });

  describe('leaving the page', () => {
    const leave = () => TestBed.inject(PendingChanges).leave();

    it('saves and goes on without asking', async () => {
      type('Polka');
      const result = leave();
      await wait(0);
      await answer(0);
      expect(await result).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('asks when the input is invalid and discards it on request', async () => {
      confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      type('');
      expect(await leave()).toBe(false);
      expect(form.draft()).toEqual({ name: '' });
      expect(await leave()).toBe(true);
      expect(form.draft()).toEqual({ name: 'Marsch' });
      form.destroy();
      expect(save).not.toHaveBeenCalled();
    });

    it('has the question ready before the person leaves', async () => {
      await wait(0);
      expect(loadConfirmService).toHaveBeenCalledTimes(1);
      confirm.mockResolvedValue(true);
      type('');
      expect(await leave()).toBe(true);
      expect(loadConfirmService).toHaveBeenCalledTimes(1);
    });

    it('asks with the dialog of the browser when the own one cannot be loaded', async () => {
      TestBed.resetTestingModule();
      loadConfirmService.mockReset().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
      const native = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
      configure();
      type('');
      expect(await leave()).toBe(false);
      expect(await leave()).toBe(true);
      expect(native).toHaveBeenCalledWith('common.save.leaveTitle\n\ncommon.save.leaveText');
      expect(loadConfirmService).toHaveBeenCalledTimes(3);
      expect(confirm).not.toHaveBeenCalled();
      native.mockRestore();
    });

    it('asks after a failed request without sending it again', async () => {
      confirm.mockResolvedValue(false);
      respond = () => throwError(() => new ApiProblem(401, 'unauthenticated'));
      form.set({ name: 'Polka' }, 'now');
      await wait(0);
      expect(await leave()).toBe(false);
      expect(save).toHaveBeenCalledTimes(1);
    });
  });
});
