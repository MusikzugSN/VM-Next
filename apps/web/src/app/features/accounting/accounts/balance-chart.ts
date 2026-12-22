import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { AccountHistoryResponse } from '@vm-web/shared';
import { VmTable } from '@vm-web/ui';

import { EuroPipe } from '../ui/euro.pipe';
import { chartOf, CHART_HEIGHT, CHART_WIDTH, nearestPoint } from './chart-geometry';

@Component({
  selector: 'vm-balance-chart',
  imports: [DatePipe, TranslocoPipe, VmTable, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './balance-chart.html',
})
export class BalanceChart {
  readonly items = input.required<AccountHistoryResponse['items']>();

  protected readonly width = CHART_WIDTH;
  protected readonly height = CHART_HEIGHT;
  protected readonly chart = computed(() => chartOf(this.items(), new Date().toLocaleDateString('sv-SE')));
  protected readonly newestFirst = computed(() => [...this.items()].reverse());
  private readonly hoverX = signal<number | null>(null);
  protected readonly hovered = computed(() => {
    const x = this.hoverX();
    return x === null ? null : nearestPoint(this.chart().points, x);
  });

  protected hover(event: PointerEvent): void {
    const box = (event.currentTarget as Element).getBoundingClientRect();
    this.hoverX.set(((event.clientX - box.left) / box.width) * CHART_WIDTH);
  }

  protected leave(): void {
    this.hoverX.set(null);
  }
}
