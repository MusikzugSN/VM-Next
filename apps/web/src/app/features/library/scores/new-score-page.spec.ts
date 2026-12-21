import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError, type Observable } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import { SessionStore } from '../../../core/auth/session.store';
import { LibraryOptions } from '../library-options';
import { emptyScoreForm } from './score-form-model';
import type { NewScoreFolder } from './new-score-folders';
import { NewScorePage } from './new-score-page';

interface Page {
  form: { set(v: ReturnType<typeof emptyScoreForm>): void };
  folders: { set(v: NewScoreFolder[]): void };
  errors(): Record<string, string>;
  save(): Promise<void>;
}

const folder = (id: string, number = ''): NewScoreFolder => ({ folder: { id, name: id, ensemble: { id: 'e', name: 'Orchester' }, showInMyArea: true, scoreCount: 0 }, number });

describe('NewScorePage (N-1, N-5)', () => {
  const post = vi.fn();
  const navigate = vi.fn();
  const runOnce = async (request: () => Observable<unknown>, options?: { onProblem?: (e: unknown) => boolean }) => {
    try {
      return { value: await new Promise((resolve, reject) => request().subscribe({ next: resolve, error: reject })) };
    } catch (error) {
      options?.onProblem?.(error);
      return undefined;
    }
  };

  function open(): Page {
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: { post } },
        { provide: ActionRunner, useValue: { runOnce } },
        { provide: Router, useValue: { navigate } },
        { provide: SessionStore, useValue: { can: () => true } },
        { provide: LibraryOptions, useValue: { fields: () => [], fieldsLoaded: () => true } },
      ],
    });
    TestBed.overrideComponent(NewScorePage, { set: { template: '', templateUrl: undefined, imports: [] } });
    const page = TestBed.createComponent(NewScorePage).componentInstance as unknown as Page;
    page.form.set({ ...emptyScoreForm(), title: 'Florentiner Marsch' });
    return page;
  }

  beforeEach(() => vi.clearAllMocks());

  it('creates the score and its folder entries in one request and opens the folders tab', async () => {
    const page = open();
    page.folders.set([folder('marschbuch'), folder('konzertmappe', ' 12 '), folder('notenheft', '3a')]);
    post.mockReturnValue(of({ id: 's1' }));
    await page.save();
    expect(post).toHaveBeenCalledOnce();
    expect(post.mock.calls[0][1]).toMatchObject({ title: 'Florentiner Marsch', folders: [{ folderId: 'marschbuch' }, { folderId: 'konzertmappe', number: '12' }, { folderId: 'notenheft', number: '3', numberSuffix: 'a' }] });
    expect(navigate).toHaveBeenCalledWith(['/library/scores/s1'], { queryParams: { tab: 'folders' } });
  });

  it('sends no folders when none are chosen', async () => {
    const page = open();
    post.mockReturnValue(of({ id: 's1' }));
    await page.save();
    expect(post.mock.calls[0][1].folders).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/library/scores/s1'], {});
  });

  it('keeps the form open and shows a taken number at its folder', async () => {
    const page = open();
    page.folders.set([folder('marschbuch', '4')]);
    post.mockReturnValue(throwError(() => new ApiProblem(400, 'validation-failed', [{ path: '/body/folders/0/number', code: 'taken' }])));
    await page.save();
    expect(page.errors()).toEqual({ 'folders/0/number': 'taken' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('checks a field with an error again on every change', async () => {
    const page = open();
    page.form.set({ ...emptyScoreForm(), title: '' });
    await page.save();
    expect(page.errors()['title']).toBe('required');
    page.form.set({ ...emptyScoreForm(), title: 'F' });
    TestBed.tick();
    expect(page.errors()['title']).toBeUndefined();
    page.form.set({ ...emptyScoreForm(), title: '' });
    TestBed.tick();
    expect(page.errors()['title']).toBe('required');
    expect(post).not.toHaveBeenCalled();
  });
});
