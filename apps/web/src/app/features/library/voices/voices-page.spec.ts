import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { VoiceContextStore } from '../../../core/voices/voice-context.store';
import { VoicesPage } from './voices-page';

describe('VoicesPage (N-6, N-11)', () => {
  const reloadAll = vi.fn();
  const confirmedDelete = vi.fn();

  function removeVoice(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: { get: () => of({ groups: [] }) } },
        { provide: SessionStore, useValue: { can: () => true } },
        { provide: ActionRunner, useValue: {} },
        { provide: ConfirmService, useValue: { confirmedDelete } },
        { provide: VoiceContextStore, useValue: { reloadAll } },
      ],
    });
    TestBed.overrideComponent(VoicesPage, { set: { template: '', templateUrl: undefined, imports: [] } });
    const page = TestBed.createComponent(VoicesPage).componentInstance as unknown as { remove(voice: { id: string; name: string }): Promise<void> };
    return page.remove({ id: 'v1', name: 'Trompete 1' });
  }

  beforeEach(() => vi.clearAllMocks());

  it('refreshes the voices offered elsewhere after a change', async () => {
    confirmedDelete.mockResolvedValue({ value: undefined });
    await removeVoice();
    expect(reloadAll).toHaveBeenCalledOnce();
  });

  it('keeps them when nothing changed', async () => {
    confirmedDelete.mockResolvedValue(null);
    await removeVoice();
    expect(reloadAll).not.toHaveBeenCalled();
  });
});
