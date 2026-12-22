import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ageGroupsFrom, FEDERATION_FIELDS, NOTICE_UNITS, NOTICE_UNTIL, reasonRequiresNotice, SHORT_NAME_MAX, STATUTE_LIMITS, type FederationField, type RuleData, type RuleKind } from '@vm-web/shared';
import { VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ToggleField } from '../../../../shared/ui/toggle-field';
import { AgeGroupLabel } from '../../ui/age-group-label';
import { dayMonthInput, euroInput, parseDayMonth, parseEuroCents } from './rule-input';

type Data = Record<string, unknown>;

@Component({
  selector: 'vm-rule-fields',
  imports: [TranslocoPipe, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, ToggleField, AgeGroupLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './rule-fields.html',
})
export class RuleFields {
  readonly kind = input.required<RuleKind>();
  readonly ruleKey = input<string | null>(null);
  readonly data = model.required<RuleData>();
  readonly models = input<readonly { key: string; name: string }[]>([]);
  readonly nameError = input<string | null>(null);
  readonly textErrors = model<ReadonlySet<string>>(new Set());

  protected readonly units = NOTICE_UNITS;
  protected readonly untilOptions = NOTICE_UNTIL;
  protected readonly federationFields = FEDERATION_FIELDS;
  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly urlMax = STATUTE_LIMITS.url;
  protected readonly federationNameMax = STATUTE_LIMITS.federationName;
  protected readonly dayMonthInput = dayMonthInput;
  protected readonly euroInput = euroInput;

  protected readonly model = computed(() => this.data() as RuleData<'model'>);
  protected readonly status = computed(() => this.data() as RuleData<'status'>);
  protected readonly requiresNotice = computed(() => reasonRequiresNotice({ key: this.ruleKey() ?? '', ...(this.data() as RuleData<'exit-reason'>) }));
  protected readonly notice = computed(() => this.data() as RuleData<'notice'>);
  protected readonly ageLimits = computed(() => this.data() as RuleData<'age-limits'>);
  protected readonly voting = computed(() => this.data() as RuleData<'voting'>);
  protected readonly federation = computed(() => this.data() as RuleData<'federation'>);
  protected readonly links = computed(() => this.data() as RuleData<'links'>);
  protected readonly name = computed(() => ('name' in this.data() ? String((this.data() as Data)['name']) : ''));
  protected readonly ageGroups = computed(() => (this.kind() === 'federation' ? ageGroupsFrom(this.federation().ageGroups) : []));

  protected hasError(field: string): boolean {
    return this.textErrors().has(field);
  }

  protected patch(patch: Data): void {
    this.data.update((d) => ({ ...(d as Data), ...patch }) as RuleData);
  }

  private mark(field: string, bad: boolean): void {
    this.textErrors.update((errors) => {
      if (bad === errors.has(field)) return errors;
      const next = new Set(errors);
      if (bad) next.add(field);
      else next.delete(field);
      return next;
    });
  }

  protected setInt(field: string, text: string, apply: (value: number) => Data = (value) => ({ [field]: value })): void {
    const value = Number(text);
    const bad = text.trim() === '' || !Number.isInteger(value);
    this.mark(field, bad);
    if (!bad) this.patch(apply(value));
  }

  protected setOptionalInt(field: string, text: string): void {
    if (text.trim() === '') {
      this.mark(field, false);
      this.patch({ [field]: null });
      return;
    }
    this.setInt(field, text);
  }

  protected setFee(text: string): void {
    const parsed = parseEuroCents(text);
    this.mark('annualFeeCents', !parsed.ok);
    if (parsed.ok) this.patch({ annualFeeCents: parsed.value });
  }

  protected setDayMonth(field: string, text: string): void {
    const parsed = parseDayMonth(text);
    const bad = !parsed.ok || parsed.value === null;
    this.mark(field, bad);
    if (parsed.ok && parsed.value) this.patch({ [field]: parsed.value });
  }

  protected setGroup(on: boolean): void {
    this.patch({ group: on ? { maxAdults: 2, maxChildren: 3 } : null });
  }

  protected setGroupLimit(field: 'maxAdults' | 'maxChildren', text: string): void {
    const group = this.model().group;
    if (group) this.setInt(`group.${field}`, text, (value) => ({ group: { ...group, [field]: value } }));
  }

  protected setAgeGroups(text: string): void {
    const limits = text
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => n <= STATUTE_LIMITS.age);
    this.patch({ ageGroups: [...new Set(limits)].sort((a, b) => a - b).slice(0, STATUTE_LIMITS.ageGroups) });
  }

  protected toggleField(field: FederationField, on: boolean): void {
    const current = this.federation().reportedFields;
    this.patch({ reportedFields: on ? FEDERATION_FIELDS.filter((f) => f === field || current.includes(f)) : current.filter((f) => f !== field) });
  }

  protected setLink(field: 'statuteUrl' | 'feeRulesUrl', text: string): void {
    this.patch({ [field]: text.trim() || null });
  }
}
