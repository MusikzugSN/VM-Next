import { Injectable, signal } from '@angular/core';

export interface UploadContext {
  scoreId?: string;
  scoreTitle?: string;
  voiceId?: string;
}

export interface PrintRequest {
  scope: 'score' | 'folder' | 'event' | 'selection';
  id: string;
  title: string;
  voiceIds?: readonly string[];
  preselect?: 'active' | 'none';
  scoreIds?: readonly string[];
  folderId?: string;
  eventId?: string;
}

abstract class DialogLauncher<T extends object> {
  readonly request = signal<T | null>(null);

  open(request: T): void {
    this.request.set({ ...request });
  }

  close(): void {
    this.request.set(null);
  }
}

@Injectable({ providedIn: 'root' })
export class UploadLauncher extends DialogLauncher<UploadContext> {
  readonly completed = signal(0);

  override open(context: UploadContext = {}): void {
    super.open(context);
  }

  notifyCompleted(): void {
    this.completed.update((n) => n + 1);
  }
}

@Injectable({ providedIn: 'root' })
export class PrintLauncher extends DialogLauncher<PrintRequest> {}
