import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CONSENT_TARGET_PREFIX, importPreviewResponseSchema, memberFieldsResponseSchema, memberFieldTarget, type ImportMappingResponse, type ImportPreviewResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmCheckbox, VmSelect, VmTable } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { SessionStore } from '../../../core/auth/session.store';
import { FieldDialog, type FieldDialogValue } from '../../library/ui/field-dialog';

type ValueField = 'gender' | 'status' | 'model' | 'ensembles' | 'consent';
const VALUE_FIELDS: readonly string[] = ['gender', 'status', 'model', 'ensembles'];

@Component({
  selector: 'vm-import-mapping',
  imports: [TranslocoPipe, VmButton, VmCard, VmCheckbox, VmSelect, VmTable, FieldDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './import-mapping.html',
})
export class ImportMapping {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);

  readonly mapping = input.required<ImportMappingResponse>();
  readonly checked = output<ImportPreviewResponse>();

  protected readonly targets = signal<Record<number, string | null>>({});
  protected readonly values = signal<Record<string, Record<string, string | null>>>({});
  protected readonly save = signal(true);
  protected readonly busy = signal(false);
  protected readonly errors = signal<string[]>([]);
  protected readonly createdTargets = signal<ImportMappingResponse['targets']>([]);
  protected readonly allTargets = computed(() => [...this.mapping().targets, ...this.createdTargets().filter((c) => !this.mapping().targets.some((t) => t.key === c.key))]);
  protected readonly canCreateField = computed(() => this.mapping().mode === 'create' && this.session.can('member.settings'));
  protected readonly creatingFor = signal<{ index: number; header: string } | null>(null);
  protected readonly fieldDialogOpen = signal(false);
  protected readonly valueGroups = computed(() => {
    const m = this.mapping();
    const groups = new Map<ValueField, Set<string>>();
    for (const column of m.columns) {
      const target = this.targets()[column.index];
      if (!target) continue;
      const field: ValueField | null = target.startsWith(CONSENT_TARGET_PREFIX) ? 'consent' : VALUE_FIELDS.includes(target) ? (target as ValueField) : null;
      if (!field) continue;
      const set = groups.get(field) ?? new Set<string>();
      const parts = field === 'ensembles' ? column.distinct.flatMap((v) => v.split(/[,;/]/).map((p) => p.trim()).filter(Boolean)) : column.distinct;
      parts.forEach((v) => set.add(v));
      groups.set(field, set);
    }
    return [...groups].map(([field, set]) => ({ field, values: [...set], options: m.values[field] }));
  });

  constructor() {
    effect(() => {
      const m = this.mapping();
      this.targets.set(Object.fromEntries(m.columns.map((c) => [c.index, c.target])));
      this.values.set(structuredClone(m.valueMapping));
    });
  }

  protected targetLabel(target: ImportMappingResponse['targets'][number]): string {
    return target.label ?? '';
  }

  protected createFieldFor(index: number, header: string): void {
    this.creatingFor.set({ index, header });
    this.fieldDialogOpen.set(true);
  }

  protected readonly createField = async (value: FieldDialogValue): Promise<boolean> => {
    const column = this.creatingFor();
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('memberSettings', 'saveField'), { id: null, name: value.name, type: value.type, required: value.required, purpose: value.purpose ?? '', options: value.options }, memberFieldsResponseSchema),
      { success: { key: 'members.import.mapping.fieldCreated', params: { name: value.name } } },
    );
    const field = done?.value.items.find((f) => f.name.toLowerCase() === value.name.toLowerCase());
    if (!field) return false;
    this.createdTargets.update((list) => [...list, { key: memberFieldTarget(field.id), kind: 'field', required: false, label: field.name }]);
    if (column) this.setTarget(column.index, memberFieldTarget(field.id));
    return true;
  };

  protected setTarget(index: number, target: string): void {
    this.targets.update((t) => ({ ...t, [index]: target || null }));
  }

  protected setValue(field: string, value: string, mapped: string): void {
    this.values.update((v) => ({ ...v, [field]: { ...(v[field] ?? {}), [value]: mapped || null } }));
  }

  protected taken(target: string, index: number): boolean {
    return Object.entries(this.targets()).some(([i, t]) => t === target && Number(i) !== index);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    const m = this.mapping();
    const body = {
      columns: m.columns.map((c) => ({ index: c.index, target: this.targets()[c.index] ?? null })),
      valueMapping: Object.fromEntries(this.valueGroups().map((g) => [g.field, Object.fromEntries(g.values.map((v) => [v, this.values()[g.field]?.[v] ?? null]))])),
      saveMapping: this.save(),
    };
    this.errors.set([]);
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'setMapping', { runId: m.runId }), body, importPreviewResponseSchema), {
      busy: this.busy,
      onProblem: (problem) => {
        if (isApiProblem(problem) && problem.code === 'validation-failed') {
          this.errors.set(problem.errors.map((e) => e.code));
          return true;
        }
        return false;
      },
    });
    if (done) this.checked.emit(done.value);
  }
}
