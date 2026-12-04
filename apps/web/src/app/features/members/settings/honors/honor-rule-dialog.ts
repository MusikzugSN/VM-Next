import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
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
  honorRuleSchema,
  honorRulesResponseSchema,
  previewHonorRuleResponseSchema,
  SHORT_NAME_MAX,
  type HonorCondition,
  type HonorConditionType,
  type HonorRule,
  type HonorRulesResponse,
} from '@vm-web/shared';
import { VmButton, VmCheckbox, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';
import { of } from 'rxjs';

import { ActionRunner } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { debounced } from '../../../../core/util/debounced';
import { FormDialog, runDialogSave } from '../../../../shared/ui/form-dialog';
import { nextKey } from '../statute/statute-format';

@Component({
  selector: 'vm-honor-rule-dialog',
  imports: [TranslocoPipe, NgIcon, VmButton, VmCheckbox, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect, FormDialog],
  viewProviders: [provideIcons({ lucidePlus, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './honor-rule-dialog.html',
})
export class HonorRuleDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly versionId = input.required<string>();
  readonly data = input.required<HonorRulesResponse>();
  readonly editing = input<HonorRule | null>(null);
  readonly saved = output<HonorRulesResponse>();

  protected readonly kinds = HONOR_KINDS;
  protected readonly awarders = HONOR_AWARDERS;
  protected readonly reasons = HONOR_REASON_MODES;
  protected readonly types = HONOR_CONDITION_TYPES;
  protected readonly limits = { name: SHORT_NAME_MAX, years: HONOR_LIMITS.years, conditions: HONOR_LIMITS.conditions };

  protected readonly rule = signal<HonorRule>(this.empty([]));
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => honorRuleSchema.safeParse(this.rule()).success);
  protected readonly otherRules = computed(() => this.data().rules.filter((r) => r.key !== this.rule().key));
  private readonly previewRule = debounced(computed(() => (this.open() && this.valid() ? this.rule() : null)), 400);
  protected readonly preview = rxResource({
    params: () => this.previewRule(),
    stream: ({ params }) => (params ? this.api.post(apiUrl('memberSettings', 'previewHonorRule'), { rule: params }, previewHonorRuleResponseSchema) : of(null)),
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.rule.set(structuredClone(this.editing() ?? this.empty(this.data().rules.map((r) => r.key)))));
    });
  }

  private empty(taken: readonly string[]): HonorRule {
    return { key: nextKey('honor', taken), name: '', kind: 'mandatory', awardedBy: 'club', consentRequired: false, reason: 'optional', combinator: 'all', conditions: [{ type: 'active-years', years: 10 }] };
  }

  protected patch(patch: Partial<HonorRule>): void {
    this.rule.update((r) => ({ ...r, ...patch }));
  }

  protected setType(index: number, type: HonorConditionType): void {
    const fresh: Record<HonorConditionType, HonorCondition> = {
      'active-years': { type: 'active-years', years: 10 },
      'member-years': { type: 'member-years', years: 25 },
      'office-years': { type: 'office-years', years: 10, offices: [] },
      qualification: { type: 'qualification', typeId: this.data().qualificationTypes[0]?.id ?? '' },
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
    if (condition.type === 'office-years') this.setCondition(index, { ...condition, offices: text.split(',').map((s) => s.trim()).filter(Boolean) });
  }

  protected addCondition(): void {
    this.rule.update((r) => ({ ...r, conditions: [...r.conditions, { type: 'active-years', years: 10 }] }));
  }

  protected removeCondition(index: number): void {
    this.rule.update((r) => ({ ...r, conditions: r.conditions.filter((_, i) => i !== index) }));
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { previousKey: this.editing()?.key ?? null, rule: this.rule() };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveHonorRule', { versionId: this.versionId() }), body, honorRulesResponseSchema), {
        success: { key: 'members.honorRules.saved' },
      });
      if (done) this.saved.emit(done.value);
      return !!done;
    });
  }
}
