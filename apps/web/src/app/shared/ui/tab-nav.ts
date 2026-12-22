import { afterRenderEffect, ChangeDetectionStrategy, Component, ElementRef, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_QUERY } from '@vm-web/shared';
import { VmBadge } from '@vm-web/ui';

export interface Tab {
  id: string;
  labelKey: string;
  params?: Record<string, unknown>;
  count?: number | null;
}

@Component({
  selector: 'vm-tab-nav',
  imports: [RouterLink, TranslocoPipe, VmBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  templateUrl: './tab-nav.html',
})
export class TabNav {
  readonly label = input.required<string>();
  readonly path = input.required<string>();
  readonly tabs = input.required<readonly Tab[]>();
  readonly current = input.required<string>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect(() => {
      this.current();
      const nav = host.querySelector('nav');
      const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
      nav.scrollLeft = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
    });
  }

  protected query(tab: Tab): Record<string, string | null> {
    return { [APP_QUERY.tab]: tab.id === this.tabs()[0].id ? null : tab.id, section: null };
  }
}
