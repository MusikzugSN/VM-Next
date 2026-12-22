import { afterNextRender, ChangeDetectionStrategy, Component, effect, ElementRef, inject, Injector, input, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { VmButton } from '@vm-web/ui';

import { focusFirstIn, listContainers } from '../../core/a11y/focus';
import type { CursorList } from '../../core/api/cursor-list';
import { NgIcon } from '@ng-icons/core';

interface PendingFocus {
  list: HTMLElement;
  count: number;
}

@Component({
  selector: 'vm-list-state',
  imports: [NgIcon, TranslocoPipe, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3 empty:hidden' },
  templateUrl: './list-state.html',
})
export class ListState {
  readonly list = input.required<CursorList<unknown>>();
  readonly emptyKey = input('common.empty');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private pending: PendingFocus | null = null;

  constructor() {
    effect(() => {
      const list = this.list();
      list.items();
      if (list.loading()) return;
      untracked(() => this.focusFirstNew());
    });
  }

  protected loadMore(): void {
    const list = this.renderedList();
    this.pending = list ? { list, count: list.children.length } : null;
    this.list().loadMore();
  }

  private focusFirstNew(): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    afterNextRender(
      () => {
        const first = pending.list.children[pending.count];
        if (first instanceof HTMLElement) focusFirstIn(first);
      },
      { injector: this.injector },
    );
  }

  private renderedList(): HTMLElement | null {
    for (let sibling = this.host.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      const [list] = listContainers(sibling);
      if (list) return list;
    }
    return null;
  }
}
