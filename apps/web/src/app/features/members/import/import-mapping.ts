import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  apiUrl,
  CONSENT_TARGET_PREFIX,
  createImportFieldsResponseSchema,
  customFieldTypeSchema,
  FIELD_TARGET_PREFIX,
  importPreviewResponseSchema,
  MEMBER_FIELD_LIMITS,
  SHORT_NAME_MAX,
  type CreateImportFieldsResponse,
  type ImportMappingResponse,
  type ImportPreviewResponse,
} from '@vm-web/shared';
import { VmButton, VmCard, VmCheckbox, VmFieldError, VmInput, VmSelect, VmTable } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { focusFirstInvalid } from '../../../core/util/focus-invalid';
import { takenByOthers } from '../../../core/util/taken-values';
import { errorsByColumn, NEW_FIELD_TARGET, newFieldDraft, newFieldProblems, newFieldsBody, type NewFieldDraft, type NewFieldErrors } from './import-new-fields';

type Target = ImportMappingResponse['targets'][number];
type Option = { value: string; label: string };

export interface ValueGroup {
  key: string;
  kind: 'gender' | 'status' | 'model' | 'ensembles' | 'consent' | 'custom';
  name: string;
  values: string[];
  options: Option[];
}

const VALUE_FIELDS: readonly string[] = ['gender', 'status', 'model', 'ensembles'];
const MULTI = /[,;/]/;

function partsOf(distinct: readonly string[], multi: boolean): string[] {
  return multi ? distinct.flatMap((v) => v.split(MULTI).map((p) => p.trim()).filter(Boolean)) : [...distinct];
}

export function valueGroupsOf(mapping: ImportMappingResponse, targets: Record<number, string | null>): ValueGroup[] {
  const byKey = new Map(mapping.targets.map((t) => [t.key, t]));
  const groups = new Map<string, ValueGroup>();
  for (const column of mapping.columns) {
    const key = targets[column.index];
    if (!key) continue;
    const target = byKey.get(key);
    let group: Omit<ValueGroup, 'values'> | null = null;
    let multi = false;
    if (key.startsWith(CONSENT_TARGET_PREFIX)) group = { key: 'consent', kind: 'consent', name: '', options: mapping.values.consent };
    else if (VALUE_FIELDS.includes(key)) {
      const kind = key as ValueGroup['kind'];
      group = { key, kind, name: '', options: mapping.values[kind as 'gender'] };
      multi = key === 'ensembles';
    } else if (key.startsWith(FIELD_TARGET_PREFIX) && (target?.fieldType === 'select' || target?.fieldType === 'multiselect')) {
      group = { key, kind: 'custom', name: target.label ?? '', options: mapping.values.fields[key] ?? [] };
      multi = target.fieldType === 'multiselect';
    }
    if (!group) continue;
    const existing = groups.get(group.key) ?? { ...group, values: [] };
    existing.values = [...new Set([...existing.values, ...partsOf(column.distinct, multi)])];
    groups.set(group.key, existing);
  }
  return [...groups.values()];
}

@Component({
  selector: 'vm-import-mapping',
  imports: [TranslocoPipe, VmButton, VmCard, VmCheckbox, VmFieldError, VmInput, VmSelect, VmTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './import-mapping.html',
})
export class ImportMapping {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly mapping = input.required<ImportMappingResponse>();
  readonly checked = output<ImportPreviewResponse>();
  readonly fieldsCreated = output<ImportMappingResponse>();

  protected readonly view = linkedSignal(() => this.mapping());
  protected readonly targets = linkedSignal<Record<number, string | null>>(() => Object.fromEntries(this.view().columns.map((c) => [c.index, c.target])));
  protected readonly values = linkedSignal<Record<string, Record<string, string | null>>>(() => structuredClone(this.view().valueMapping));
  protected readonly save = signal(true);
  protected readonly busy = signal(false);
  protected readonly errors = signal<string[]>([]);
  protected readonly newTarget = NEW_FIELD_TARGET;
  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly purposeLimits = MEMBER_FIELD_LIMITS.purpose;
  protected readonly fieldTypes = customFieldTypeSchema.options;
  protected readonly newDrafts = signal<Record<number, NewFieldDraft>>({});
  protected readonly newErrors = signal<NewFieldErrors>({});
  private readonly focusInvalid = focusFirstInvalid();
  private lastPurpose = '';
  protected readonly valueGroups = computed(() => valueGroupsOf(this.view(), this.targets()));
  protected readonly taken = computed<Record<number, ReadonlySet<string>>>(() => {
    const { columns } = this.view();
    const targetOf = ({ index }: { index: number }) => {
      const target = this.targets()[index];
      return target && target !== NEW_FIELD_TARGET ? target : null;
    };
    return Object.fromEntries(columns.map((column) => [column.index, takenByOthers(columns, column, targetOf)]));
  });
  private readonly newIndexes = computed(() => this.view().columns.filter((c) => this.targets()[c.index] === NEW_FIELD_TARGET).map((c) => c.index));

  protected targetText(target: Target): { key: string; params: Record<string, unknown> } {
    if (target.kind === 'consent') return { key: 'members.import.mapping.consent', params: { name: target.label ?? '' } };
    if (target.kind === 'custom') return { key: 'members.import.mapping.custom', params: { name: target.label ?? '' } };
    return { key: `members.import.fields.${target.key}`, params: {} };
  }

  protected setTarget(index: number, target: string): void {
    this.targets.update((t) => ({ ...t, [index]: target || null }));
    const column = this.view().columns.find((c) => c.index === index);
    if (target === NEW_FIELD_TARGET && column && !this.newDrafts()[index]) this.newDrafts.update((d) => ({ ...d, [index]: newFieldDraft(column, this.lastPurpose) }));
  }

  protected patchNew(index: number, patch: Partial<NewFieldDraft>): void {
    if (patch.purpose !== undefined) this.lastPurpose = patch.purpose;
    this.newDrafts.update((d) => ({ ...d, [index]: { ...d[index], ...patch } }));
    this.newErrors.update((e) => ({ ...e, [index]: {} }));
  }

  protected setValue(group: string, value: string, mapped: string): void {
    this.values.update((v) => ({ ...v, [group]: { ...(v[group] ?? {}), [value]: mapped || null } }));
  }

  private fieldsAdded(result: CreateImportFieldsResponse): void {
    const targets = { ...this.targets() };
    const values = { ...this.values() };
    this.view.set(result.mapping);
    const drafts = { ...this.newDrafts() };
    for (const created of result.created) {
      targets[created.index] = created.target;
      delete drafts[created.index];
      if (Object.keys(created.valueMapping).length) values[created.target] = created.valueMapping;
    }
    this.targets.set(targets);
    this.values.set(values);
    this.newDrafts.set(drafts);
    this.fieldsCreated.emit(result.mapping);
  }

  private async createNewFields(): Promise<boolean> {
    const indexes = this.newIndexes();
    if (!indexes.length) return true;
    const problems = newFieldProblems(indexes, this.newDrafts());
    this.newErrors.set(problems);
    if (Object.keys(problems).length) {
      this.focusInvalid();
      return false;
    }
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'createFields', { runId: this.view().runId }), newFieldsBody(indexes, this.newDrafts()), createImportFieldsResponseSchema), {
      busy: this.busy,
      success: { key: 'members.import.createFields.created', params: { count: indexes.length } },
      onProblem: (problem) => {
        if (!isApiProblem(problem) || problem.code !== 'validation-failed') return false;
        this.newErrors.set(errorsByColumn(indexes, this.newDrafts(), problem.errors));
        this.focusInvalid();
        return true;
      },
    });
    if (!done) return false;
    this.fieldsAdded(done.value);
    return true;
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (!(await this.createNewFields())) return;
    const m = this.view();
    const body = {
      columns: m.columns.map((c) => ({ index: c.index, target: this.targets()[c.index] ?? null })),
      valueMapping: Object.fromEntries(this.valueGroups().map((g) => [g.key, Object.fromEntries(g.values.map((v) => [v, this.values()[g.key]?.[v] ?? null]))])),
      saveMapping: this.save(),
    };
    this.errors.set([]);
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'setMapping', { runId: m.runId }), body, importPreviewResponseSchema), {
      busy: this.busy,
      onProblem: (problem) => {
        if (isApiProblem(problem) && problem.code === 'validation-failed') {
          this.errors.set([...new Set(problem.errors.map((e) => e.code))]);
          return true;
        }
        return false;
      },
    });
    if (done) this.checked.emit(done.value);
  }
}
