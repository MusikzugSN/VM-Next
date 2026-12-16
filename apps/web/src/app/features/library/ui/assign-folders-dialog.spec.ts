import { TestBed } from '@angular/core/testing';
import type { FolderListItem } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import { AssignFoldersDialog } from './assign-folders-dialog';

const folder = (id: string): FolderListItem => ({ id, name: id, ensemble: { id: 'e', name: 'Orchester' }, showInMyArea: true, scoreCount: 0 });
const scores = [
  { id: 's1', title: 'Alte Kameraden' },
  { id: 's2', title: 'Böhmischer Traum' },
];

interface Dialog {
  open: { set(v: boolean): void; (): boolean };
  chosen: { set(v: FolderListItem[]): void; (): FolderListItem[] };
  blocks(): { folder: FolderListItem; preview: Record<string, string | null> | null; startCode: string | null; plan?: { errors: Record<string, string> } }[];
  setNumber(folderId: string, scoreId: string, value: string): void;
  submit(): Promise<void>;
}

describe('AssignFoldersDialog (N-5)', () => {
  const get = vi.fn(() => of({ startNumber: '3', takenNumbers: ['1', '2'], containedScoreIds: [] as string[] }));
  const post = vi.fn();
  const notify = vi.fn();
  const run = async (action: () => Promise<unknown>, options?: { onProblem?: (e: unknown) => boolean }) => {
    try {
      return { value: await action() };
    } catch (error) {
      options?.onProblem?.(error);
      return undefined;
    }
  };

  let setScores: (value: typeof scores) => void;

  async function open(): Promise<Dialog> {
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: { get, post } },
        { provide: ActionRunner, useValue: { run, notify } },
      ],
    });
    TestBed.overrideComponent(AssignFoldersDialog, { set: { template: '', templateUrl: undefined, imports: [] } });
    const fixture = TestBed.createComponent(AssignFoldersDialog);
    fixture.componentRef.setInput('scores', scores);
    setScores = (value) => {
      fixture.componentRef.setInput('scores', value);
      fixture.detectChanges();
    };
    const dialog = fixture.componentInstance as unknown as Dialog;
    dialog.open.set(true);
    await fixture.whenStable();
    dialog.chosen.set([folder('marschbuch'), folder('konzertmappe')]);
    await fixture.whenStable();
    return dialog;
  }

  beforeEach(() => vi.clearAllMocks());

  it('previews numbers per chosen folder and sends one request per folder in list order', async () => {
    const dialog = await open();
    expect(dialog.blocks().map((b) => b.preview)).toEqual([
      { s1: '3', s2: '4' },
      { s1: '3', s2: '4' },
    ]);
    dialog.setNumber('konzertmappe', 's2', '9');
    post.mockReturnValue(of({ added: [], skipped: [] }));
    await dialog.submit();
    expect(post.mock.calls.map(([url, body]) => [String(url).split('/').slice(-2)[0], body])).toEqual([
      ['marschbuch', { entries: [{ scoreId: 's1', numberSuffix: null }, { scoreId: 's2', numberSuffix: null }] }],
      ['konzertmappe', { entries: [{ scoreId: 's1', numberSuffix: null }, { scoreId: 's2', number: '9', numberSuffix: null }] }],
    ]);
    expect(dialog.open()).toBe(false);
  });

  it('marks a taken number at its row, keeps the dialog open and drops folders already done', async () => {
    const dialog = await open();
    post
      .mockReturnValueOnce(of({ added: [{ scoreId: 's1', number: '3' }], skipped: [] }))
      .mockReturnValueOnce(throwError(() => new ApiProblem(400, 'validation-failed', [{ path: '/body/entries/1/number', code: 'taken' }])));
    await dialog.submit();
    expect(dialog.open()).toBe(true);
    expect(dialog.chosen().map((f) => f.id)).toEqual(['konzertmappe']);
    expect(dialog.blocks()[0].plan?.errors).toEqual({ s2: 'taken' });
    expect(notify).toHaveBeenCalled();
  });

  it('keeps its scores when the page clears the selection after a partial success', async () => {
    const dialog = await open();
    post
      .mockReturnValueOnce(of({ added: [{ scoreId: 's1', number: '3' }], skipped: [] }))
      .mockReturnValueOnce(throwError(() => new ApiProblem(400, 'validation-failed', [{ path: '/body/entries/1/number', code: 'taken' }])));
    await dialog.submit();
    setScores([]);
    expect(dialog.blocks()[0].plan?.errors).toEqual({ s2: 'taken' });
    dialog.setNumber('konzertmappe', 's2', '12');
    post.mockReturnValueOnce(of({ added: [], skipped: [] }));
    await dialog.submit();
    expect(post.mock.calls[2][1]).toEqual({ entries: [{ scoreId: 's1', numberSuffix: null }, { scoreId: 's2', number: '12', numberSuffix: null }] });
  });

  it('shows the start number error of the API at the field', async () => {
    const dialog = await open();
    post.mockReturnValueOnce(throwError(() => new ApiProblem(400, 'validation-failed', [{ path: '/body/startNumber', code: 'number_too_long' }])));
    await dialog.submit();
    expect(dialog.blocks()[0].startCode).toBe('number_too_long');
  });
});
