import { TestBed } from '@angular/core/testing';

import { UploadLauncher } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { ReviewCountStore } from '../../core/review/review-count.store';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { TranslocoService } from '@jsverse/transloco';
import { VmToastService } from '@vm-web/ui';
import { finalize, NEVER, of } from 'rxjs';
import { UploadDialog } from './upload-dialog';
import { addFiles } from './upload-model';
import { ScanConverter } from './scan-convert/scan-converter';

function setup(options: { canApprove?: boolean; get?: ReturnType<typeof vi.fn> } = {}) {
  const reloadOptions = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: VoiceContextStore, useValue: { reloadOptions } },
      { provide: SessionStore, useValue: { can: (permission: string) => permission === 'sheet.approve' && !!options.canApprove } },
      { provide: ApiClient, useValue: { get: options.get ?? vi.fn() } },
      { provide: ScanConverter, useValue: { supported: () => true } },
      ...[ReviewCountStore, TranslocoService, VmToastService].map((provide) => ({ provide, useValue: {} })),
    ],
  });
  TestBed.overrideComponent(UploadDialog, { set: { template: '', templateUrl: undefined, imports: [] } });
  return { reloadOptions, fixture: TestBed.createComponent(UploadDialog) };
}

describe('UploadDialog (N-11)', () => {
  it.each(['cancelUpload', 'close'])('stops a running upload (%s)', async (way) => {
    const { fixture } = setup();
    let running = false;
    const uploadWithProgress = vi.fn(() => {
      running = true;
      return NEVER.pipe(finalize(() => (running = false)));
    });
    Object.assign(TestBed.inject(ApiClient), { uploadWithProgress });
    const info = vi.fn();
    Object.assign(TestBed.inject(VmToastService), { info });
    Object.assign(TestBed.inject(TranslocoService), { translate: (key: string) => key });
    const dialog = fixture.componentInstance as unknown as {
      open: { set(open: boolean): void };
      items: { (): unknown[]; set(items: unknown[]): void };
      sending(): boolean;
      send(): Promise<void>;
      cancelUpload(): void;
    };
    TestBed.inject(UploadLauncher).open();
    fixture.detectChanges();
    dialog.items.set(addFiles([], [new File(['a'], 'Marsch.pdf', { type: 'application/pdf' })], { scoreId: null, scoreTitle: null, voiceId: null }));
    const sending = dialog.send();
    await vi.waitFor(() => expect(running).toBe(true));
    if (way === 'close') dialog.open.set(false);
    else dialog.cancelUpload();
    fixture.detectChanges();
    await sending;
    expect(running).toBe(false);
    expect(dialog.sending()).toBe(false);
    expect(dialog.items()).toHaveLength(1);
    expect(info).toHaveBeenCalledWith('upload.cancelled');
  });

  it('takes the default for scans from the configuration, only for approvers (N-10, S-4)', async () => {
    const get = vi.fn(() => of({ defaultImageMode: 'bw' }));
    const { fixture } = setup({ canApprove: true, get });
    const dialog = fixture.componentInstance as unknown as { imageMode(): string; canConvert(): boolean };
    TestBed.inject(UploadLauncher).open();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog.canConvert()).toBe(true);
    expect(dialog.imageMode()).toBe('bw');
    expect(get).toHaveBeenCalledWith('/internal/v1/uploads/upload-options', expect.anything());
  });

  it('offers no conversion without the right to approve', () => {
    const get = vi.fn();
    const { fixture } = setup({ get });
    TestBed.inject(UploadLauncher).open();
    fixture.detectChanges();
    expect((fixture.componentInstance as unknown as { canConvert(): boolean }).canConvert()).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it('asks for the current voices every time it opens', () => {
    const { reloadOptions, fixture } = setup();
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

  it('ends splitting a PDF when it closes', () => {
    const { fixture } = setup();
    const dialog = fixture.componentInstance as unknown as { open: { set(open: boolean): void }; splitKey: { (): string | null; set(key: string): void } };
    TestBed.inject(UploadLauncher).open();
    fixture.detectChanges();
    dialog.splitKey.set('a');
    fixture.detectChanges();
    expect(dialog.splitKey()).toBe('a');
    dialog.open.set(false);
    fixture.detectChanges();
    expect(dialog.splitKey()).toBeNull();
  });
});
