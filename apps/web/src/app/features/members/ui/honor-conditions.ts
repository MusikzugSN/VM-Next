import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { HonorCondition } from '@vm-web/shared';

@Component({
  selector: 'vm-honor-conditions',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './honor-conditions.html',
})
export class HonorConditions {
  readonly conditions = input.required<readonly HonorCondition[]>();
  readonly combinator = input<'all' | 'any'>('all');
  readonly ruleNames = input<Readonly<Record<string, string>>>({});
  readonly typeNames = input<Readonly<Record<string, string>>>({});

  protected readonly items = computed(() =>
    this.conditions().map((c) => {
      switch (c.type) {
        case 'office-years':
          return c.offices.length ? { key: 'office-years-named', params: { years: c.years, offices: c.offices.join(', ') } } : { key: c.type, params: { years: c.years } };
        case 'qualification':
          return { key: c.type, params: { name: this.typeNames()[c.typeId] ?? '' } };
        case 'honor':
          return { key: c.type, params: { name: this.ruleNames()[c.ruleKey] ?? c.ruleKey } };
        default:
          return { key: c.type, params: { years: c.years } };
      }
    }),
  );
}
