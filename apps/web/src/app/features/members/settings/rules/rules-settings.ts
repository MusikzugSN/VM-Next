import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { apiUrl, isSingleRuleKind, RULE_GROUPS, RULE_KIND_GROUP, RULE_KINDS, rulesResponseSchema, type RuleKind, type RulesResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmMenuImports } from '@vm-web/ui';

import { ApiClient } from '../../../../core/api/api-client';
import { PageProblem } from '../../../../shared/ui/page-problem';
import { RuleDialog, type RuleDialogTarget } from './rule-dialog';
import { groupRules, isAlways, type RuleRow } from './rule-format';

@Component({
  selector: 'vm-rules-settings',
  imports: [DatePipe, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmMenuImports, PageProblem, RuleDialog],
  viewProviders: [provideIcons({ lucidePlus })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './rules-settings.html',
})
export class RulesSettings {
  private readonly api = inject(ApiClient);

  readonly readonly = input(false);

  protected readonly resource = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'rules'), rulesResponseSchema) });
  private readonly latest = signal<RulesResponse | null>(null);
  protected readonly data = computed(() => this.latest() ?? (this.resource.hasValue() ? this.resource.value() : null));
  protected readonly date = linkedSignal<string, string>({ source: () => this.data()?.today ?? '', computation: (today, previous) => previous?.value || today });
  protected readonly groups = computed(() => groupRules(this.data()?.items ?? [], this.date()));
  protected readonly menu = RULE_GROUPS.map((group) => ({ group, kinds: RULE_KINDS.filter((k) => RULE_KIND_GROUP[k] === group) }));
  protected readonly isAlways = isAlways;
  protected readonly isSingle = isSingleRuleKind;

  protected readonly dialogOpen = signal(false);
  protected readonly target = signal<RuleDialogTarget>({ kind: 'model', item: null, versionId: null });

  protected add(kind: RuleKind): void {
    const existing = isSingleRuleKind(kind) ? (this.data()?.items.find((i) => i.kind === kind) ?? null) : null;
    this.target.set({ kind, item: existing, versionId: null });
    this.dialogOpen.set(true);
  }

  protected openRow(row: RuleRow): void {
    this.target.set({ kind: row.item.kind, item: row.item, versionId: row.version.id });
    this.dialogOpen.set(true);
  }

  protected saved(response: RulesResponse): void {
    this.latest.set(response);
  }

  protected planned(row: RuleRow): boolean {
    return row.version.validFrom > this.date();
  }
}
