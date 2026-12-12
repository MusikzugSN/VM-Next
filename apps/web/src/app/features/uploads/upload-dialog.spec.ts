import { TestBed } from '@angular/core/testing';

import { UploadLauncher } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { ReviewCountStore } from '../../core/review/review-count.store';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { TranslocoService } from '@jsverse/transloco';
import { VmToastService } from '@vm-web/ui';
import { UploadDialog } from './upload-dialog';

describe('UploadDialog (N-11)', () => {
  it('asks for the current voices every time it opens', () => {
    const reloadOptions = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: VoiceContextStore, useValue: { reloadOptions } },
        ...[ApiClient, SessionStore, ReviewCountStore, TranslocoService, VmToastService].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    TestBed.overrideComponent(UploadDialog, { set: { template: '', templateUrl: undefined, imports: [] } });
    const fixture = TestBed.createComponent(UploadDialog);
    const dialog = fixture.componentInstance as unknown as { open: { set(open: boolean): void } };
    const launcher = TestBed.inject(UploadLauncher);
    fixture.detectChanges();
    expect(reloadOptions).not.toHaveBeenCalled();

    for (const times of [1, 2]) {
      launcher.open();
      fixture.detectChanges();
      expect(reloadOptions).toHaveBeenCalledTimes(times);
      dialog.open.set(false);
      fixture.detectChanges();
    }
  });
});
