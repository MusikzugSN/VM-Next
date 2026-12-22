import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ImportDefaults, ImportPreviewResponse } from '@vm-web/shared';
import { Subject } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import { ImportDefaultsBox } from './import-defaults';

const none: ImportDefaults = { modelKey: null, ensembleIds: [], statusKey: null, entryDate: null };
const previewWith = (defaults: ImportDefaults) =>
  ({ runId: '0190a000-0000-7000-8000-000000000001', gaps: { membership: 2, ensemble: 0, entryDate: 2, status: 0 }, defaults, defaultStatus: null, defaultOptions: { models: [{ value: 'active', label: 'Aktiv' }], ensembles: [], statuses: [] } }) as unknown as ImportPreviewResponse;

describe('ImportDefaultsBox (V-53)', () => {
  let answers: Subject<ImportPreviewResponse>[];
  const post = vi.fn<(...args: unknown[]) => Subject<ImportPreviewResponse>>(() => {
    const answer = new Subject<ImportPreviewResponse>();
    answers.push(answer);
    return answer;
  });
  const bodies = () => post.mock.calls.map(([, body]) => body);

  async function render() {
    answers = [];
    post.mockClear();
    TestBed.configureTestingModule({
      imports: [ImportDefaultsBox, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [provideRouter([]), { provide: ApiClient, useValue: { post } }],
    });
    const fixture = TestBed.createComponent(ImportDefaultsBox);
    fixture.componentRef.setInput('preview', previewWith(none));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const choose = async (selector: string, value: string) => {
      const field = el.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    return { fixture, el, choose };
  }

  it('keeps a default that is still being saved when the next one is set', async () => {
    const { fixture, choose } = await render();
    await choose('select', 'active');
    await choose('input', '2020-05-01');
    expect(bodies()).toEqual([{ ...none, modelKey: 'active' }]);
    answers[0].next(previewWith({ ...none, modelKey: 'active' }));
    answers[0].complete();
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(bodies()[1]).toEqual({ ...none, modelKey: 'active', entryDate: '2020-05-01' });
    fixture.destroy();
  });

  it('drops the error once the refused date is cleared', async () => {
    const { fixture, el, choose } = await render();
    await choose('input', '2030-01-01');
    answers[0].error(new ApiProblem(400, 'validation-failed', [{ path: '/body/entryDate', code: 'date_in_future' }]));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[role=alert]')).not.toBeNull();
    });
    await choose('input', '');
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });
});
