import { computed, Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class FloatingBarStore {
  private readonly bars = signal(0);
  readonly visible = computed(() => this.bars() > 0);

  show(): () => void {
    this.bars.update((n) => n + 1);
    return () => this.bars.update((n) => n - 1);
  }
}
