import { computed, DestroyRef, inject, signal, type Signal, type WritableSignal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';

import { isApiProblem } from '../api/api-problem';
import { PendingChanges } from './pending-changes';

export const AUTO_SAVE_DELAY_MS = 2_000;

export type SaveStatus = 'idle' | 'dirty' | 'invalid' | 'saving' | 'saved' | 'error';

export interface AutoSaveOptions<Draft, Body, Result> {
  initial: Draft;
  body: (draft: Draft) => Body | null;
  save: (body: Body) => Observable<Result>;
  saved?: (result: Result, body: Body) => void;
  key?: (draft: Draft) => unknown;
}

export class AutoSave<Draft, Body = unknown, Result = unknown> {
  private readonly current: WritableSignal<Draft>;
  private readonly savedDraft: WritableSignal<Draft>;
  private readonly original: WritableSignal<Draft>;
  private readonly state = signal<SaveStatus>('idle');
  private readonly failure = signal<unknown>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<boolean> | null = null;
  private destroyed = false;
  private dropped = false;

  readonly draft: Signal<Draft>;
  readonly status: Signal<SaveStatus> = this.state.asReadonly();
  readonly errorKey = computed(() => {
    const failure = this.failure();
    return isApiProblem(failure) ? failure.messageKey : 'errors.unknown';
  });
  readonly fieldErrors = computed<Record<string, string>>(() => {
    const failure = this.failure();
    if (!isApiProblem(failure)) return {};
    return failure.code === 'name-taken' ? { name: 'name_taken' } : failure.fieldErrors();
  });
  readonly canRevert: Signal<boolean>;

  constructor(private readonly options: AutoSaveOptions<Draft, Body, Result>) {
    this.current = signal(options.initial);
    this.savedDraft = signal(options.initial);
    this.original = signal(options.initial);
    this.draft = this.current.asReadonly();
    this.canRevert = computed(() => this.differs(this.current(), this.original()));
  }

  load(draft: Draft): void {
    const unchanged = !this.pending();
    const sameAsShown = !this.differs(draft, this.current());
    this.savedDraft.set(sameAsShown ? this.current() : draft);
    if (!unchanged || sameAsShown) {
      if (!this.pending()) this.settled();
      return;
    }
    this.current.set(draft);
    this.original.set(draft);
    this.failure.set(null);
    this.state.set('idle');
  }

  set(draft: Draft, timing: 'later' | 'now' = 'later'): void {
    this.dropped = false;
    this.current.set(draft);
    this.failure.set(null);
    this.stopTimer();
    if (!this.pending()) return this.settled();
    if (this.state() !== 'invalid' || this.options.body(draft) !== null) this.state.set('dirty');
    if (timing === 'now') void this.settle();
    else this.timer = setTimeout(() => void this.settle(), AUTO_SAVE_DELAY_MS);
  }

  update(change: (draft: Draft) => Draft, timing: 'later' | 'now' = 'later'): void {
    this.set(change(this.current()), timing);
  }

  pending(): boolean {
    return this.running !== null || this.differs(this.current(), this.savedDraft());
  }

  settle(): Promise<boolean> {
    this.stopTimer();
    if (this.running) return this.running;
    if (!this.pending()) return Promise.resolve(true);
    if (this.state() === 'error') return Promise.resolve(false);
    return this.start();
  }

  retry(): void {
    this.stopTimer();
    if (!this.running && this.pending()) void this.start();
  }

  revert(): void {
    this.set(this.original(), 'now');
  }

  discard(): void {
    this.stopTimer();
    this.dropped = this.running !== null;
    this.current.set(this.savedDraft());
    this.failure.set(null);
    this.state.set('idle');
  }

  destroy(): void {
    void this.settle();
    this.destroyed = true;
  }

  private start(): Promise<boolean> {
    this.running = this.saveUntilSettled().finally(() => (this.running = null));
    return this.running;
  }

  private async saveUntilSettled(): Promise<boolean> {
    while (this.differs(this.current(), this.savedDraft())) {
      const draft = this.current();
      const body = this.options.body(draft);
      if (body === null) {
        this.state.set('invalid');
        return false;
      }
      this.state.set('saving');
      try {
        const result = await firstValueFrom(this.options.save(body));
        this.savedDraft.set(draft);
        if (this.dropped) return this.endDropped(draft);
        if (!this.destroyed) this.options.saved?.(result, body);
      } catch (error) {
        if (this.dropped) return this.endDropped(this.savedDraft());
        if (this.timer && this.differs(this.current(), draft)) {
          this.state.set('dirty');
          return false;
        }
        this.failure.set(error);
        this.state.set(Object.keys(this.fieldErrors()).length ? 'invalid' : 'error');
        return false;
      }
      if (this.timer && this.differs(this.current(), this.savedDraft())) {
        this.state.set('dirty');
        return false;
      }
    }
    this.stopTimer();
    this.state.set('saved');
    return true;
  }

  private endDropped(draft: Draft): true {
    this.dropped = false;
    this.current.set(draft);
    this.state.set('idle');
    return true;
  }

  private settled(): void {
    if (this.running) return;
    this.stopTimer();
    if (this.state() !== 'idle') this.state.set('saved');
  }

  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private differs(a: Draft, b: Draft): boolean {
    if (a === b || this.same(this.keyOf(a), this.keyOf(b))) return false;
    const [left, right] = [this.options.body(a), this.options.body(b)];
    return left === null || right === null || !this.same(left, right);
  }

  private keyOf(draft: Draft): unknown {
    return this.options.key ? this.options.key(draft) : draft;
  }

  private same(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
  }
}

export function autoSave<Draft, Body, Result>(options: AutoSaveOptions<Draft, Body, Result>): AutoSave<Draft, Body, Result> {
  const form = new AutoSave(options);
  const unregister = inject(PendingChanges).register(form);
  inject(DestroyRef).onDestroy(() => {
    unregister();
    form.destroy();
  });
  return form;
}
