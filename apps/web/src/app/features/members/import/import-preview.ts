import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, IMPORT_FILTERS, IMPORT_PERSON_FIELD, importCommitResponseSchema, importPreviewResponseSchema, type ImportCommitResponse, type ImportPreviewResponse, type ImportRow } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmChip, VmSwitch, VmTable } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ImportDefaultsBox } from './import-defaults';
import { importFieldKey } from './import-fields';
import { ImportRowDialog } from './import-row-dialog';
import { NgIcon } from '@ng-icons/core';

type Filter = (typeof IMPORT_FILTERS)[number];

export function rowTone(state: ImportRow['state']): 'success' | 'error' | 'warning' | 'neutral' | 'tertiary' {
  return state === 'ok' ? 'success' : state === 'error' ? 'error' : state === 'duplicate' ? 'warning' : state === 'unmatched' ? 'tertiary' : 'neutral';
}

@Component({
  selector: 'vm-import-preview',
  imports: [NgIcon, TranslocoPipe, RouterLink, VmBadge, VmButton, VmCard, VmCheckbox, VmChip, VmSwitch, VmTable, PluralPipe, ImportDefaultsBox, ImportRowDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './import-preview.html',
})
export class ImportPreview {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly preview = input.required<ImportPreviewResponse>();
  readonly targetNames = input<Record<string, string>>({});
  readonly changed = output<ImportPreviewResponse>();
  readonly back = output<void>();
  readonly committed = output<ImportCommitResponse>();

  protected readonly filters = IMPORT_FILTERS;
  protected readonly tone = rowTone;
  protected readonly filter = signal<Filter>('all');
  protected readonly busy = signal(false);
  protected readonly editRow = signal<ImportRow | null>(null);
  protected readonly editOpen = signal(false);
  protected readonly fieldLabelKey = importFieldKey;
  protected readonly personField = IMPORT_PERSON_FIELD;
  protected readonly familyKinds = ['family', 'same-address'] as const;
  protected readonly rows = computed(() => {
    const f = this.filter();
    return this.preview().rows.filter((r) => f === 'all' || (f === 'family' ? !!r.familyKey : r.state === f));
  });
  protected readonly blocked = computed(() => this.preview().counts.error + this.preview().counts.duplicate > 0);
  protected readonly nothing = computed(() => this.preview().counts.ok === 0);

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected targetName(field: string): string {
    return this.targetNames()[field] ?? '';
  }

  protected count(f: Filter): number | null {
    const c = this.preview().counts;
    return f === 'all' ? this.preview().rows.length : f === 'family' ? c.families : c[f];
  }

  protected async act(body: Record<string, unknown>): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'resolveRow', { runId: this.preview().runId }), body, importPreviewResponseSchema), { busy: this.busy });
    if (done) this.changed.emit(done.value);
  }

  protected skip(row: ImportRow): void {
    void this.act({ action: 'skip', rowId: row.id });
  }

  protected include(row: ImportRow): void {
    void this.act({ action: 'include', rowId: row.id });
  }

  protected edit(row: ImportRow): void {
    this.editRow.set(row);
    this.editOpen.set(true);
  }

  protected effectiveStatus(): string {
    const { defaults, defaultOptions, defaultStatus } = this.preview();
    return defaultOptions.statuses.find((o) => o.value === defaults.statusKey)?.label ?? defaultStatus?.name ?? '';
  }

  protected families(kind: ImportPreviewResponse['families'][number]['kind']): ImportPreviewResponse['families'] {
    return this.preview().families.filter((f) => f.kind === kind);
  }

  protected async family(key: string, accept: boolean): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'acceptFamily', { runId: this.preview().runId }), { familyKey: key, accept }, importPreviewResponseSchema), { busy: this.busy });
    if (done) this.changed.emit(done.value);
  }

  protected async guardian(childRowId: string, guardianRowId: string, accept: boolean): Promise<void> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberImport', 'acceptGuardian', { runId: this.preview().runId }), { childRowId, guardianRowId, accept }, importPreviewResponseSchema), { busy: this.busy });
    if (done) this.changed.emit(done.value);
  }

  protected missing(row: ImportRow): ImportRow['warnings'] {
    return row.warnings.filter((w) => w.code === 'missing');
  }

  protected notes(row: ImportRow): ImportRow['warnings'] {
    return row.warnings.filter((w) => w.code !== 'missing');
  }

  protected async commit(): Promise<void> {
    if (this.blocked() || this.busy()) return;
    const done = await this.actions.run(() => firstValueFrom(this.api.post(apiUrl('memberImport', 'commit', { runId: this.preview().runId }), {}, importCommitResponseSchema)), { busy: this.busy });
    if (done) this.committed.emit(done.value);
  }
}
