import { ChangeDetectionStrategy, Component, effect, inject, input, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { apiUrl, ensemblePrintRulesResponseSchema, printRulesSchema, type PaperFormat, type PrintMode, type PrintRule } from '@vm-web/shared';

import { VmButton, VmCard, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { pluralKey } from '../../core/i18n/plural.pipe';
import { SectionProblem } from '../../shared/ui/section-problem';
import { autoSave } from '../../core/forms/auto-save';
import { AutoSaveForm } from '../../shared/ui/auto-save-form';
import { SaveState } from '../../shared/ui/save-state';

export function sheetsFor(pages: number, mode: PrintMode): number {
  return mode === 'duplex' ? Math.ceil(pages / 2) : pages;
}
export function ruleEnd(rules: readonly PrintRule[], index: number): number | null {
  const next = rules[index + 1];
  return next ? next.fromPages - 1 : null;
}

@Component({
  selector: 'vm-print-rules-editor',
  imports: [AutoSaveForm, SaveState, VmCard, NgIcon, TranslocoPipe, VmButton, VmIconButton, VmInput, VmSelect, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './print-rules-editor.html',
})
export class PrintRulesEditor {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly transloco = inject(TranslocoService);

  readonly ensembleId = input.required<string>();
  readonly ensembleName = input('');
  readonly canEdit = input(false);

  protected readonly modes: PrintMode[] = ['simplex', 'duplex'];
  protected readonly papers: PaperFormat[] = ['a4', 'a3'];
  protected readonly ruleEnd = ruleEnd;
  protected readonly sheetsFor = sheetsFor;

  protected readonly data = rxResource({
    params: () => this.ensembleId(),
    stream: ({ params }) => this.api.get(apiUrl('system', 'ensemblePrintRules', { ensembleId: params }), ensemblePrintRulesResponseSchema),
  });
  protected readonly form = autoSave({
    initial: [] as PrintRule[],
    body: (rules: PrintRule[]) => {
      const parsed = printRulesSchema.safeParse(rules);
      return parsed.success ? { rules: parsed.data } : null;
    },
    save: (body) =>
      this.isInherited(body.rules)
        ? this.api.postVoid(apiUrl('system', 'resetPrintRules', { ensembleId: this.ensembleId() }))
        : this.api.postVoid(apiUrl('system', 'setPrintRules', { ensembleId: this.ensembleId() }), body),
    saved: () => this.data.reload(),
  });
  protected readonly draft = this.form.draft;
  private inherited: { ensembleId: string; rules: string } | null = null;

  constructor() {
    effect(() => {
      if (!this.data.hasValue()) return;
      const { own, rules } = this.data.value();
      if (!own) this.inherited = { ensembleId: untracked(this.ensembleId), rules: JSON.stringify(printRulesSchema.parse(rules)) };
      untracked(() => this.form.load(rules.map((r) => ({ ...r }))));
    });
  }
  protected sampleText(pages: number, mode: PrintMode, paper: PaperFormat): string {
    const sheets = sheetsFor(pages, mode);
    return this.transloco.translate('print.setup.rules.sample', {
      pages: this.transloco.translate(pluralKey('print.pages', pages), { count: pages }),
      sheets: this.transloco.translate(pluralKey('print.setup.rules.sheets', sheets), { count: sheets }),
      mode: this.transloco.translate(`print.setup.rules.modes.${mode}`),
      paper: this.transloco.translate(`print.paper.${paper}`),
    });
  }
  protected rangeLabel(from: number, end: number | null): string {
    const t = (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params);
    if (end === null) return t('print.setup.rules.rangeFrom', { from });
    if (end === from) return t(from === 1 ? 'print.setup.rules.rangeOne' : 'print.setup.rules.rangeSingle', { from });
    return t('print.setup.rules.range', { from, end });
  }

  protected validAt(index: number): boolean {
    const rules = this.draft();
    return index === 0 || (Number.isInteger(rules[index].fromPages) && rules[index].fromPages > rules[index - 1].fromPages);
  }

  protected setFrom(index: number, value: number): void {
    this.form.update((rules) => rules.map((r, i) => (i === index ? { ...r, fromPages: Number.isFinite(value) ? Math.trunc(value) : r.fromPages } : r)));
  }

  protected setMode(index: number, mode: PrintMode): void {
    this.form.update((rules) => rules.map((r, i) => (i === index ? { ...r, mode } : r)));
  }

  protected setPaper(index: number, paper: PaperFormat): void {
    this.form.update((rules) => rules.map((r, i) => (i === index ? { ...r, paper } : r)));
  }

  protected add(): void {
    this.form.update((rules) => {
      const last = rules.at(-1);
      return [...rules, { fromPages: (last?.fromPages ?? 0) + 1, mode: last?.mode === 'duplex' ? 'simplex' : 'duplex', paper: last?.paper ?? 'a4' }];
    }, 'now');
  }

  protected remove(index: number): void {
    this.form.update((rules) => rules.filter((_, i) => i !== index), 'now');
  }

  protected async createOwn(): Promise<void> {
    if (!(await this.form.settle())) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'setPrintRules', { ensembleId: this.ensembleId() }), { rules: this.draft() }), {
      success: { key: 'print.setup.rules.createOwnDone' },
    });
    if (!done) return;
    this.inherited = null;
    this.data.reload();
  }

  private isInherited(rules: readonly PrintRule[]): boolean {
    return this.inherited?.ensembleId === this.ensembleId() && this.inherited.rules === JSON.stringify(rules);
  }

  protected async reset(): Promise<void> {
    await this.form.settle();
    this.form.discard();
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'resetPrintRules', { ensembleId: this.ensembleId() })), {
      success: { key: 'print.setup.rules.resetDone' },
    });
    if (done) this.data.reload();
  }
}
