import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { VoiceContextStore } from '../../../core/voices/voice-context.store';
import { VoicesPage } from './voices-page';

const voice = (id: string) => ({ id, name: id, substitutes: [], sheetCount: 0, lineupCount: 0 });
const trumpets = { instrument: { id: 'trumpet', name: 'Trompete' }, voices: ['tp1', 'tp2', 'tp3'].map(voice) };

interface Page {
  groups(): (typeof trumpets)[];
  remove(voice: { id: string; name: string }): Promise<void>;
  dropVoice(group: typeof trumpets, event: { previousIndex: number; currentIndex: number }): Promise<void>;
}

describe('VoicesPage (N-6, N-11)', () => {
  const reloadAll = vi.fn();
  const confirmedDelete = vi.fn();
  const postVoid = vi.fn();
  const get = vi.fn(() => of({ groups: [trumpets] }));
  const runOnce = vi.fn();

  async function open(): Promise<Page> {
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: { get, postVoid } },
        { provide: SessionStore, useValue: { can: () => true } },
        { provide: ActionRunner, useValue: { runOnce } },
        { provide: ConfirmService, useValue: { confirmedDelete } },
        { provide: VoiceContextStore, useValue: { reloadAll } },
      ],
    });
    TestBed.overrideComponent(VoicesPage, { set: { template: '', templateUrl: undefined, imports: [] } });
    const fixture = TestBed.createComponent(VoicesPage);
    await fixture.whenStable();
    return fixture.componentInstance as unknown as Page;
  }

  const order = (page: Page) => page.groups()[0].voices.map((v) => v.id);

  beforeEach(() => vi.clearAllMocks());

  it('refreshes the voices offered elsewhere after a change', async () => {
    confirmedDelete.mockResolvedValue({ value: undefined });
    await (await open()).remove(voice('tp1'));
    expect(reloadAll).toHaveBeenCalledOnce();
  });

  it('keeps them when nothing changed', async () => {
    confirmedDelete.mockResolvedValue(null);
    await (await open()).remove(voice('tp1'));
    expect(reloadAll).not.toHaveBeenCalled();
  });

  it('shows the dropped order at once and saves it', async () => {
    const page = await open();
    runOnce.mockImplementation(async (request: () => unknown) => {
      request();
      expect(order(page)).toEqual(['tp2', 'tp3', 'tp1']);
      return { value: undefined };
    });
    await page.dropVoice(trumpets, { previousIndex: 0, currentIndex: 2 });
    expect(postVoid).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('trumpet'), { voiceIds: ['tp2', 'tp3', 'tp1'] });
    expect(reloadAll).toHaveBeenCalledOnce();
  });

  it('loads the saved order again when saving fails', async () => {
    const page = await open();
    runOnce.mockResolvedValue(null);
    await page.dropVoice(trumpets, { previousIndex: 0, currentIndex: 2 });
    await vi.waitFor(() => expect(order(page)).toEqual(['tp1', 'tp2', 'tp3']));
    expect(reloadAll).not.toHaveBeenCalled();
  });

  it('saves nothing when the voice is dropped where it was', async () => {
    await (await open()).dropVoice(trumpets, { previousIndex: 1, currentIndex: 1 });
    expect(runOnce).not.toHaveBeenCalled();
  });
});
