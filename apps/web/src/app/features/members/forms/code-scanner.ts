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
  private timer: ReturnType<typeof setInterval> | null = null;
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
    const Detector = barcodeDetector();
    if (!Detector || this.stream) return;
    this.failed.set(false);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = this.stream;
      await video.play();
      const detector = new Detector({ formats: ['qr_code'] });
      this.timer = setInterval(async () => {
        const [found] = await detector.detect(video).catch(() => []);
        const code = found ? formCodeFromUrl(found.rawValue) : null;
        if (!code) return;
        this.open.set(false);
        this.scanned.emit(code);
      }, SCAN_INTERVAL_MS);
    } catch {
      this.failed.set(true);
      this.stop();
    }
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
