import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideX } from '@ng-icons/lucide';
import {
  ageGroupsFrom,
  FEDERATION_FIELDS,
  NOTICE_UNITS,
  NOTICE_UNTIL,
  SHORT_NAME_MAX,
  STATUTE_LIMITS,
  type FederationField,
  type StatuteContent,
} from '@vm-web/shared';

import { VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';

import { ToggleField } from '../../../../shared/ui/toggle-field';
import { AgeGroupLabel } from '../../ui/age-group-label';
import { withError } from './statute-errors';
import { changedSections, dayMonthInput, nextKey, parseDayMonth, type StatuteSection } from './statute-format';
import { StatuteModels } from './statute-models';
import { StatuteStatuses } from './statute-statuses';

@Component({
  selector: 'vm-statute-form',
  imports: [
    TranslocoPipe,
    NgIcon,
    VmBadge,
    VmButton,
    VmCard,
    VmCheckbox,
    VmField,
    VmFieldLabel,
    VmIconButton,
    VmInput,
    VmSelect,
    ToggleField,
    StatuteModels,
    StatuteStatuses,
    AgeGroupLabel,
  ],
  viewProviders: [provideIcons({ lucidePlus, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './statute-form.html',
})
export class StatuteForm {
  readonly content = model.required<StatuteContent>();
  readonly previous = input<StatuteContent | null>(null);
  readonly readonly = input(false);
  readonly invalid = input<ReadonlySet<string>>(new Set());
  readonly textErrors = model<ReadonlySet<string>>(new Set());

  protected readonly units = NOTICE_UNITS;
  protected readonly untilOptions = NOTICE_UNTIL;
  protected readonly federationFields = FEDERATION_FIELDS;
  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly urlMax = STATUTE_LIMITS.url;
  protected readonly federationNameMax = STATUTE_LIMITS.federationName;
  protected readonly dayMonthInput = dayMonthInput;
  protected readonly newReason = signal('');

  protected readonly changed = computed(() => changedSections(this.content(), this.previous()));
  protected readonly votingStatuses = computed(() =>
    this.content()
      .statuses.filter((s) => s.canVote)
      .map((s) => s.name)
      .join(', '),
  );

  protected isChanged(section: StatuteSection): boolean {
    return this.changed().has(section);
  }

  protected hasError(path: string): boolean {
    return this.invalid().has(path) || this.textErrors().has(path);
  }

  protected patch<K extends StatuteSection>(section: K, value: StatuteContent[K]): void {
    this.content.update((content) => ({ ...content, [section]: value }));
  }

  protected setInt(path: string, text: string, apply: (value: number) => void): void {
    const value = Number(text);
    const bad = text.trim() === '' || !Number.isInteger(value);
    this.textErrors.update((errors) => withError(errors, path, bad));
    if (!bad) apply(value);
  }

  protected setAge(field: 'childUntil' | 'trainingUntil' | 'trainingProofMonths', text: string): void {
    this.setInt(`ageLimits.${field}`, text, (value) => this.patch('ageLimits', { ...this.content().ageLimits, [field]: value }));
  }

  protected setReferenceDate(text: string): void {
    const parsed = parseDayMonth(text);
    const bad = !parsed.ok || parsed.value === null;
    this.textErrors.update((errors) => withError(errors, 'ageLimits.referenceDate', bad));
    if (parsed.ok && parsed.value) this.patch('ageLimits', { ...this.content().ageLimits, referenceDate: parsed.value });
  }

  protected setNotice(patch: Partial<StatuteContent['notice']>): void {
    this.patch('notice', { ...this.content().notice, ...patch });
  }

  protected setNoticeAmount(text: string): void {
    this.setInt('notice.amount', text, (amount) => this.setNotice({ amount }));
  }

  protected setMinAge(text: string): void {
    this.setInt('voting.minAge', text, (minAge) => this.patch('voting', { minAge }));
  }

  protected addReason(): void {
    const name = this.newReason().trim();
    if (!name || this.content().exitReasons.length >= STATUTE_LIMITS.exitReasons) return;
    const reasons = this.content().exitReasons;
    this.patch('exitReasons', [...reasons, { key: nextKey('reason', reasons.map((r) => r.key)), name }]);
    this.newReason.set('');
  }

  protected removeReason(key: string): void {
    this.patch(
      'exitReasons',
      this.content().exitReasons.filter((r) => r.key !== key),
    );
  }

  protected setFederation(patch: Partial<StatuteContent['federation']>): void {
    this.patch('federation', { ...this.content().federation, ...patch });
  }

  protected readonly ageGroups = computed(() => ageGroupsFrom(this.content().federation.ageGroups));

  protected setAgeGroups(text: string): void {
    const limits = text
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => n <= STATUTE_LIMITS.age);
    this.setFederation({ ageGroups: [...new Set(limits)].sort((a, b) => a - b).slice(0, STATUTE_LIMITS.ageGroups) });
  }

  protected toggleField(field: FederationField, on: boolean): void {
    const current = this.content().federation.reportedFields;
    const next = on ? FEDERATION_FIELDS.filter((f) => f === field || current.includes(f)) : current.filter((f) => f !== field);
    this.setFederation({ reportedFields: next });
  }

  protected setLink(field: 'statuteUrl' | 'feeRulesUrl', text: string): void {
    this.patch('links', { ...this.content().links, [field]: text.trim() || null });
  }
}
