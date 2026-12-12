import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideX } from '@ng-icons/lucide';
import {
  apiUrl,
  HONOR_AWARDERS,
  HONOR_CONDITION_TYPES,
  HONOR_KINDS,
  HONOR_LIMITS,
  HONOR_REASON_MODES,
  honorRuleDataSchema,
  previewHonorRuleResponseSchema,
  SHORT_NAME_MAX,
  type HonorCondition,
  type HonorConditionType,
  type RuleData,
} from '@vm-web/shared';
import { VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';
import { of } from 'rxjs';

import { ApiClient } from '../../../../core/api/api-client';
import { debounced } from '../../../../core/util/debounced';

export type HonorRuleData = RuleData<'honor-rule'>;

export const EMPTY_HONOR_RULE: HonorRuleData = {
  name: '',
  kind: 'mandatory',
  awardedBy: 'club',
  consentRequired: false,
  reason: 'optional',
  combinator: 'all',
  conditions: [{ type: 'active-years', years: 10 }],
};

@Component({
  selector: 'vm-honor-rule-fields',
  imports: [TranslocoPipe, NgIcon, VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect],
  viewProviders: [provideIcons({ lucidePlus, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './honor-rule-fields.html',
})
export class HonorRuleFields {
  private readonly api = inject(ApiClient);

  readonly rule = model.required<HonorRuleData>();
  readonly ruleKey = input<string | null>(null);
  readonly nameError = input<string | null>(null);
  readonly readonly = input(false);
  readonly qualificationTypes = input<readonly { id: string; name: string }[]>([]);
  readonly offices = input<readonly string[]>([]);
  readonly otherRules = input<readonly { key: string; name: string }[]>([]);

  protected readonly kinds = HONOR_KINDS;
  protected readonly awarders = HONOR_AWARDERS;
  protected readonly reasons = HONOR_REASON_MODES;
  protected readonly types = HONOR_CONDITION_TYPES;
  protected readonly limits = { name: SHORT_NAME_MAX, years: HONOR_LIMITS.years, conditions: HONOR_LIMITS.conditions };

  private readonly valid = computed(() => honorRuleDataSchema.safeParse(this.rule()).success);
  private readonly previewRule = debounced(
    computed(() => (this.valid() && !this.readonly() ? { ...this.rule(), key: this.ruleKey() ?? 'preview' } : null)),
    400,
  );
  protected readonly preview = rxResource({
    params: () => this.previewRule(),
    stream: ({ params }) => (params ? this.api.post(apiUrl('memberSettings', 'previewHonorRule'), { rule: params }, previewHonorRuleResponseSchema) : of(null)),
  });

  protected patch(patch: Partial<HonorRuleData>): void {
    this.rule.update((r) => ({ ...r, ...patch }));
  }

  protected setType(index: number, type: HonorConditionType): void {
    const fresh: Record<HonorConditionType, HonorCondition> = {
      'active-years': { type: 'active-years', years: 10 },
      'member-years': { type: 'member-years', years: 25 },
      'office-years': { type: 'office-years', years: 10, offices: [] },
      qualification: { type: 'qualification', typeId: this.qualificationTypes()[0]?.id ?? '' },
      age: { type: 'age', years: 60 },
      honor: { type: 'honor', ruleKey: this.otherRules()[0]?.key ?? '' },
    };
    this.setCondition(index, fresh[type]);
  }

  protected setCondition(index: number, condition: HonorCondition): void {
    this.rule.update((r) => ({ ...r, conditions: r.conditions.map((c, i) => (i === index ? condition : c)) }));
  }

  protected setYears(index: number, condition: HonorCondition, text: string): void {
    if ('years' in condition) this.setCondition(index, { ...condition, years: Math.round(Number(text)) || 0 });
  }

  protected setOffices(index: number, condition: HonorCondition, text: string): void {
    if (condition.type === 'office-years')
      this.setCondition(index, {
        ...condition,
        offices: text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
  }

  protected addCondition(): void {
    this.rule.update((r) => ({ ...r, conditions: [...r.conditions, { type: 'active-years', years: 10 }] }));
  }

  protected removeCondition(index: number): void {
    this.rule.update((r) => ({ ...r, conditions: r.conditions.filter((_, i) => i !== index) }));
  }
}
