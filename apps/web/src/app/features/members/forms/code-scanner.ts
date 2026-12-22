import { ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef, inject, model, output, signal, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { formCodeFromUrl } from '@vm-web/shared';

import { FormDialog } from '../../../shared/ui/form-dialog';

interface DetectedCode {
  rawValue: string;
}
interface Detector {
  detect(source: HTMLVideoElement): Promise<DetectedCode[]>;
}
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

const SCAN_INTERVAL_MS = 300;

export function barcodeDetector(): DetectorConstructor | null {
  const candidate = (globalThis as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
  return candidate && typeof navigator !== 'undefined' && !!navigator.mediaDevices ? candidate : null;
}

@Component({
  selector: 'vm-code-scanner',
  imports: [TranslocoPipe, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './code-scanner.html',
})
export class CodeScanner {
  readonly open = model(false);
  readonly scanned = output<string>();

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private run = 0;
  protected readonly failed = signal(false);

  constructor() {
    effect(() => {
      const video = this.video()?.nativeElement;
      if (this.open() && video) void this.start(video);
      else this.stop();
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private async start(video: HTMLVideoElement): Promise<void> {
    this.stop();
    const Detector = barcodeDetector();
    if (!Detector) return;
    const run = this.run;
    this.failed.set(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (run !== this.run) return stopTracks(stream);
      this.stream = stream;
      video.srcObject = stream;
      await video.play();
      if (run === this.run) void this.scan(new Detector({ formats: ['qr_code'] }), video, run);
    } catch {
      if (run !== this.run) return;
      this.failed.set(true);
      this.stop();
    }
  }

  private async scan(detector: Detector, video: HTMLVideoElement, run: number): Promise<void> {
    const [found] = await detector.detect(video).catch(() => []);
    if (run !== this.run) return;
    const code = found ? formCodeFromUrl(found.rawValue) : null;
    if (!code) {
      this.timer = setTimeout(() => void this.scan(detector, video, run), SCAN_INTERVAL_MS);
      return;
    }
    this.stop();
    this.open.set(false);
    this.scanned.emit(code);
  }

  private stop(): void {
    this.run++;
    clearTimeout(this.timer);
    if (this.stream) stopTracks(this.stream);
    this.stream = null;
  }
}

function stopTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
