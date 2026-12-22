import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { deferred, type Deferred } from '../../../../testing/deferred';
import { CodeScanner } from './code-scanner';

describe('CodeScanner', () => {
  const FORM_URL = 'https://vm.example.org/einwilligung/EW-7K3Q-9M2D';
  let camera: Deferred<MediaStream>;
  let playing: Deferred<void>;
  const detect = vi.fn<() => Promise<{ rawValue: string }[]>>();
  const getUserMedia = vi.fn(() => camera.promise);
  let fixture: ComponentFixture<CodeScanner>;

  const stream = () => {
    const stop = vi.fn();
    return { stop, media: { getTracks: () => [{ stop }] } as unknown as MediaStream };
  };
  const wait = async (ms = 0) => {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };
  const setOpen = async (open: boolean) => {
    fixture.componentRef.setInput('open', open);
    fixture.detectChanges();
    await wait();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    camera = deferred();
    playing = deferred();
    detect.mockResolvedValue([]);
    vi.stubGlobal('BarcodeDetector', class { detect = detect; });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => playing.promise);
    TestBed.configureTestingModule({ imports: [CodeScanner, TranslocoTestingModule.forRoot({ langs: { 'de-DE': {} }, translocoConfig: { defaultLang: 'de-DE' } })] });
    fixture = TestBed.createComponent(CodeScanner);
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('stops the camera when the dialog closes while the camera is being asked for', async () => {
    await setOpen(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    await setOpen(false);
    const { stop, media } = stream();
    camera.resolve(media);
    await wait(1000);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(detect).not.toHaveBeenCalled();
  });

  it('stops the camera when the dialog closes before the video plays', async () => {
    const { stop, media } = stream();
    camera.resolve(media);
    await setOpen(true);
    await setOpen(false);
    playing.resolve();
    await wait(1000);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(detect).not.toHaveBeenCalled();
  });

  it('starts again after closing', async () => {
    await setOpen(true);
    await setOpen(false);
    await setOpen(true);
    const { stop, media } = stream();
    camera.resolve(media);
    playing.resolve();
    await wait();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(detect).toHaveBeenCalled();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('reports a recognised code once, closes and stops the camera', async () => {
    const scanned = vi.fn();
    fixture.componentInstance.scanned.subscribe(scanned);
    const { stop, media } = stream();
    camera.resolve(media);
    playing.resolve();
    await setOpen(true);
    detect.mockResolvedValue([{ rawValue: FORM_URL }]);
    await wait(1000);
    expect(scanned.mock.calls).toEqual([['EW-7K3Q-9M2D']]);
    expect(fixture.componentInstance.open()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('does not report a code that is recognised after closing', async () => {
    const detected = deferred<{ rawValue: string }[]>();
    detect.mockReturnValue(detected.promise);
    const scanned = vi.fn();
    fixture.componentInstance.scanned.subscribe(scanned);
    camera.resolve(stream().media);
    playing.resolve();
    await setOpen(true);
    await setOpen(false);
    detected.resolve([{ rawValue: FORM_URL }]);
    await wait();
    expect(scanned).not.toHaveBeenCalled();
  });
});
