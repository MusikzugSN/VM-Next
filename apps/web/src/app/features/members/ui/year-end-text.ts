import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { YearEndCase } from '@vm-web/shared';

@Component({
  selector: 'vm-year-end-text',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './year-end-text.html',
})
export class YearEndText {
  private readonly dates = new DatePipe(inject(LOCALE_ID));

  readonly item = input.required<YearEndCase>();

  protected readonly textKey = computed(() => {
    const c = this.item();
    const variant = c.kind === 'limit-exceeded' && c.values['age'] === null ? 'limit-exceeded-group' : c.kind;
    return `members.checks.yearEnd.${c.current ? 'textsNow' : 'texts'}.${variant}`;
  });

  protected params(someone: string): Record<string, unknown> {
    const c = this.item();
    const until = c.values['until'];
    return { ...c.values, name: c.person?.name ?? someone, until: typeof until === 'string' ? this.dates.transform(until, 'dd.MM.yyyy') : until };
  }
}
