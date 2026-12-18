import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  apiUrl,
  isSingleRuleKind,
  RULE_DATA_SCHEMAS,
  RULE_SINCE_ALWAYS,
  ruleNameTaken,
  ruleVersionAt,
  rulesResponseSchema,
  versionsOf,
  type RuleData,
  type RuleItem,
  type RuleKind,
  type RulesResponse,
  type RuleVersion,
  type RuleVersionState,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCheckbox, VmField, VmFieldLabel, VmInput, type VmBadgeTone } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../../shared/ui/form-dialog';
import { HonorRuleFields, type HonorRuleData } from './honor-rule-fields';
import { draftFor, endsPreviousOn, newDraft, validPeriod, withMode, type RuleDraft, type RuleMode } from './rule-draft';
import { RuleFields } from './rule-fields';
import { isAlways, ruleName, ruleSummary } from './rule-format';
import { NgIcon } from '@ng-icons/core';

export interface RuleDialogTarget {
  kind: RuleKind;
  item: RuleItem | null;
  versionId: string | null;
}

const STATE_TONES: Record<RuleVersionState, VmBadgeTone> = { planned: 'warning', current: 'success', past: 'neutral' };

@Component({
  selector: 'vm-rule-dialog',
  imports: [NgIcon, DatePipe, TranslocoPipe, VmBadge, VmButton, VmCheckbox, VmField, VmFieldLabel, VmInput, FormDialog, RuleFields, HonorRuleFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './rule-dialog.html',
})
export class RuleDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  readonly open = model(false);
  readonly target = input.required<RuleDialogTarget>();
  readonly readonly = input(false);
  readonly rules = input.required<RulesResponse>();
  readonly saved = output<RulesResponse>();

  protected readonly always = RULE_SINCE_ALWAYS;
  protected readonly isAlways = isAlways;
  protected readonly summaryOf = ruleSummary;
  protected readonly draft = signal<RuleDraft | null>(null);
  protected readonly textErrors = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);

  protected readonly kind = computed(() => this.target().kind);
  protected readonly item = computed(() => this.target().item);
  protected readonly today = computed(() => this.rules().today);
  protected readonly selected = computed(() => this.item()?.versions.find((v) => v.id === this.draft()?.versionId) ?? null);
  protected readonly single = computed(() => isSingleRuleKind(this.kind()));
  protected readonly titleKey = computed(() => {
    const item = this.item();
    if (this.single()) return `members.rules.kinds.${this.kind()}`;
    return item ? 'members.rules.plain' : `members.rules.dialog.add.${this.kind()}`;
  });
  protected readonly titleParams = computed(() => {
    const item = this.item();
    const version = item ? (ruleVersionAt(versionsOf(item), this.today()) ?? item.versions[item.versions.length - 1]) : null;
    return version ? (ruleName(this.kind(), version.data).params ?? {}) : {};
  });
  protected readonly endsOn = computed(() => {
    const draft = this.draft();
    return draft && !this.readonly() ? endsPreviousOn(this.item(), draft) : null;
  });
  protected readonly canChooseMode = computed(() => {
    if (this.readonly()) return false;
    const version = this.selected();
    const item = this.item();
    return !!version && !!item && version.state === 'current' && version === item.versions[item.versions.length - 1];
  });
  protected readonly canDelete = computed(() => !this.readonly() && this.selected()?.state === 'planned');
  protected readonly canEnd = computed(() => {
    const version = this.selected();
    return !this.readonly() && !!version && version.state === 'current' && version.validTo === null;
  });
  protected readonly nameError = computed(() => {
    const draft = this.draft();
    if (!draft) return null;
    const others = this.rules().items.flatMap((i) => versionsOf(i).map((v) => ({ kind: i.kind, key: i.key, validFrom: v.validFrom, validTo: v.validTo, data: v.data })));
    const own = { kind: this.kind(), key: this.item()?.key ?? null, validFrom: draft.validFrom, validTo: draft.validTo, data: draft.data };
    return ruleNameTaken(own, others) ? 'name_taken' : null;
  });
  protected readonly valid = computed(() => {
    const draft = this.draft();
    if (!draft || this.textErrors().size > 0 || this.nameError() || !validPeriod(draft)) return false;
    return RULE_DATA_SCHEMAS[this.kind()].safeParse(draft.data).success;
  });
  protected readonly models = computed(() => this.namesOf('model'));
  protected readonly otherHonors = computed(() => this.namesOf('honor-rule'));
  protected readonly honorData = computed(() => this.draft()?.data as HonorRuleData);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const target = this.target();
      untracked(() => {
        this.textErrors.set(new Set());
        const item = target.item;
        if (!item) {
          this.draft.set(newDraft(target.kind, this.today()));
          return;
        }
        const version = item.versions.find((v) => v.id === target.versionId) ?? item.versions[item.versions.length - 1];
        this.draft.set(this.draftOf(item, version));
      });
    });
  }

  private draftOf(item: RuleItem, version: RuleVersion): RuleDraft {
    const draft = draftFor(item, version, this.today());
    return this.readonly() ? withMode(item, version, draft, 'correct', this.today()) : draft;
  }

  private namesOf(kind: RuleKind): { key: string; name: string }[] {
    const own = this.item()?.key;
    return this.rules()
      .items.filter((i) => i.kind === kind && i.key !== own)
      .map((i) => {
        const version = ruleVersionAt(versionsOf(i), this.today()) ?? i.versions[i.versions.length - 1];
        return { key: i.key, name: 'name' in version.data ? String(version.data.name) : i.key };
      });
  }

  protected tone(state: RuleVersionState): VmBadgeTone {
    return STATE_TONES[state];
  }

  protected select(version: RuleVersion): void {
    const item = this.item();
    if (!item) return;
    this.textErrors.set(new Set());
    this.draft.set(this.draftOf(item, version));
  }

  protected setMode(mode: RuleMode): void {
    const item = this.item();
    const version = this.selected();
    const draft = this.draft();
    if (item && version && draft) this.draft.set(withMode(item, version, draft, mode, this.today()));
  }

  protected patch(patch: Partial<RuleDraft>): void {
    this.draft.update((d) => (d ? { ...d, ...patch } : d));
  }

  protected setData(data: RuleData): void {
    this.patch({ data });
  }

  protected setAlways(on: boolean): void {
    this.patch({ validFrom: on ? RULE_SINCE_ALWAYS : this.today() });
  }

  protected end(): void {
    const version = this.selected();
    if (version) this.patch({ mode: 'correct', validFrom: version.validFrom, validTo: this.today() });
  }

  protected submit(): void {
    const draft = this.draft();
    if (!draft || !this.valid() || this.busy()) return;
    const body = {
      kind: this.kind(),
      key: this.item()?.key ?? null,
      mode: draft.mode,
      versionId: draft.mode === 'correct' ? draft.versionId : null,
      validFrom: draft.validFrom,
      validTo: draft.validTo,
      data: draft.data,
    };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'saveRule'), body, rulesResponseSchema), { success: { key: 'members.rules.saved' } });
      if (done) this.saved.emit(done.value);
      return !!done;
    });
  }

  protected async remove(): Promise<void> {
    const version = this.selected();
    if (!version || this.busy()) return;
    const done = await this.confirm.confirmedDelete(
      'members.rules.dialog.deleteTitle',
      'members.rules.dialog.deleteText',
      { date: version.validFrom.split('-').reverse().join('.') },
      () => this.api.post(apiUrl('memberSettings', 'deleteRuleVersion', { versionId: version.id }), {}, rulesResponseSchema),
      { success: { key: 'members.rules.deleted' } },
    );
    if (!done) return;
    this.saved.emit(done.value);
    this.open.set(false);
  }
}
