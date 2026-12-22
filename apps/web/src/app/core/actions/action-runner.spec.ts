import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import { VmToastService } from '@vm-web/ui';


import { ApiProblem } from '../api/api-problem';
import { ActionRunner } from './action-runner';

interface ErrorToastOptions {
  duration: number;
  important: boolean;
  action: { label: string; onClick: () => void };
  onDismiss: () => void;
}

describe('ActionRunner', () => {
  const sonner = { success: vi.fn(), error: vi.fn<(text: string, options: ErrorToastOptions) => string>(() => 'toast-1'), dismiss: vi.fn() };
  const translate = vi.fn((key: string) => key);
  let runner: ActionRunner;
  let routerEvents: Subject<unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    routerEvents = new Subject();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events: routerEvents, url: '/a' } },
        { provide: VmToastService, useValue: sonner },
        { provide: TranslocoService, useValue: { translate } },
      ],
    });
    runner = TestBed.inject(ActionRunner);
  });

  it('wraps the result, also for actions without a value', async () => {
    await expect(runner.run(async () => 7)).resolves.toEqual({ value: 7 });
    await expect(runner.run(async () => undefined)).resolves.toEqual({ value: undefined });
    expect(sonner.success).not.toHaveBeenCalled();
  });

  it('shows the success toast with its params', async () => {
    await runner.run(async () => 1, { success: { key: 'saved', params: { name: 'A' } } });
    expect(translate).toHaveBeenCalledWith('saved', { name: 'A' });
    expect(sonner.success).toHaveBeenCalledWith('saved');
  });

  it('offers to undo when the action can be reverted', async () => {
    const undo = vi.fn();
    await runner.run(async () => 1, { success: { key: 'renamed', undo } });
    const [text, options] = sonner.success.mock.calls[0];
    expect(text).toBe('renamed');
    expect(options.action.label).toBe('common.actions.undo');
    options.action.onClick();
    expect(undo).toHaveBeenCalledOnce();
  });

  it('shows the text of an API problem and returns undefined', async () => {
    const result = await runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken')));
    expect(result).toBeUndefined();
    expect(sonner.error).toHaveBeenCalledWith('errors.name-taken', expect.objectContaining({ duration: Number.POSITIVE_INFINITY, important: true }));
  });

  it('falls back to errors.unknown or the given key for other failures', async () => {
    await runner.run(() => Promise.reject(new Error('boom')));
    await runner.run(() => Promise.reject(new Error('boom')), { fallbackKey: 'zip.failed' });
    expect(sonner.error.mock.calls.map(([text]) => text)).toEqual(['errors.unknown', 'zip.failed']);
  });

  it('keeps the API problem text when a fallback key is given', async () => {
    await runner.run(() => Promise.reject(new ApiProblem(403, 'forbidden')), { fallbackKey: 'zip.failed' });
    expect(sonner.error).toHaveBeenCalledWith('errors.forbidden', expect.anything());
  });

  it('skips the toast only when onProblem returns true', async () => {
    await runner.run(() => Promise.reject(new Error('a')), { onProblem: () => true });
    expect(sonner.error).not.toHaveBeenCalled();
    await runner.run(() => Promise.reject(new Error('b')), { onProblem: () => false });
    expect(sonner.error).toHaveBeenCalledOnce();
  });

  it('hands problems to the field handler of the form that started the action instead of a snackbar', async () => {
    const handler = vi.fn((problem: unknown) => problem instanceof ApiProblem && problem.code === 'name-taken');
    const result = await runner.withFieldProblems(handler, () => runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken'))));
    expect(result).toBeUndefined();
    expect(handler).toHaveBeenCalledOnce();
    expect(sonner.error).not.toHaveBeenCalled();
  });

  it('shows the snackbar when the field handler does not take the problem', async () => {
    await runner.withFieldProblems(() => false, () => runner.run(() => Promise.reject(new ApiProblem(500, 'internal-error'))));
    expect(sonner.error).toHaveBeenCalledOnce();
  });

  it('does not keep the field handler for later actions', async () => {
    const handler = vi.fn(() => true);
    await runner.withFieldProblems(handler, () => Promise.resolve());
    await runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken')));
    expect(handler).not.toHaveBeenCalled();
    expect(sonner.error).toHaveBeenCalledOnce();
  });

  describe('with a toaster on the page', () => {
    let toaster: HTMLElement;

    beforeEach(() => {
      toaster = document.body.appendChild(document.createElement('vm-toaster'));
    });

    afterEach(() => toaster.remove());

    it('keeps the error toast open and runs the action again on „Erneut versuchen“', async () => {
      const action = vi.fn().mockRejectedValueOnce(new ApiProblem(500, 'unknown')).mockResolvedValueOnce('ok');
      const pending = runner.run(action, { success: { key: 'done' } });
      await vi.waitFor(() => expect(sonner.error).toHaveBeenCalledOnce());
      const [, options] = sonner.error.mock.calls[0];
      expect(options.duration).toBe(Number.POSITIVE_INFINITY);
      expect(options.important).toBe(true);
      expect(options.action.label).toBe('common.actions.retry');
      options.action.onClick();
      await expect(pending).resolves.toEqual({ value: 'ok' });
      expect(action).toHaveBeenCalledTimes(2);
      expect(sonner.success).toHaveBeenCalledWith('done');
    });

    it('returns at once without „Erneut versuchen“ when the action starts in a form', async () => {
      const form = document.body.appendChild(document.createElement('form'));
      const button = form.appendChild(document.createElement('button'));
      button.focus();
      await expect(runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken')))).resolves.toBeUndefined();
      expect(sonner.error).toHaveBeenCalledWith('errors.name-taken', expect.objectContaining({ duration: Number.POSITIVE_INFINITY, important: true }));
      form.remove();
    });

    it('closes the error when the person moves to another page, not when only the query changes', async () => {
      const form = document.body.appendChild(document.createElement('form'));
      form.appendChild(document.createElement('button')).focus();
      await runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken')));
      routerEvents.next(new NavigationEnd(2, '/a?q=x', '/a?q=x'));
      expect(sonner.dismiss).not.toHaveBeenCalled();
      routerEvents.next(new NavigationEnd(3, '/b', '/b'));
      expect(sonner.dismiss).toHaveBeenCalledWith('toast-1');
      form.remove();
    });

    it('resolves undefined when the error toast is closed by moving to another page', async () => {
      const pending = runner.run(() => Promise.reject(new Error('boom')));
      await vi.waitFor(() => expect(sonner.error).toHaveBeenCalledOnce());
      routerEvents.next(new NavigationEnd(2, '/b', '/b'));
      expect(sonner.dismiss).toHaveBeenCalledWith('toast-1');
      await expect(pending).resolves.toBeUndefined();
    });

    it('closes the error of a form once a later action succeeds', async () => {
      const form = document.body.appendChild(document.createElement('form'));
      form.appendChild(document.createElement('button')).focus();
      await runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken')));
      expect(sonner.dismiss).not.toHaveBeenCalled();
      await runner.run(async () => 1, { success: { key: 'saved' } });
      expect(sonner.dismiss).toHaveBeenCalledWith('toast-1');
      form.remove();
    });

    it('keeps an error with „Erneut versuchen“ open when another action succeeds', async () => {
      void runner.run(() => Promise.reject(new Error('boom')));
      await vi.waitFor(() => expect(sonner.error).toHaveBeenCalledOnce());
      await runner.run(async () => 1);
      expect(sonner.dismiss).not.toHaveBeenCalled();
    });

    it('resolves undefined when the error toast is closed', async () => {
      const pending = runner.run(() => Promise.reject(new Error('boom')));
      await vi.waitFor(() => expect(sonner.error).toHaveBeenCalledOnce());
      sonner.error.mock.calls[0][1].onDismiss();
      await expect(pending).resolves.toBeUndefined();
    });
  });
});
