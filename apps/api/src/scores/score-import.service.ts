import { Inject, Injectable } from '@nestjs/common';
import {
  SCORE_IMPORT_NEW_FIELD_PREFIX,
  type ScoreImportAction,
  type ScoreImportBody,
  type ScoreImportIssue,
  type ScoreImportResponse,
  type ScoreImportResultRow,
  type ScoreImportRow,
  type ValidationError,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { appendTo } from '../common/collections';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import type { FieldDef } from '../common/custom-fields';
import { matchKey, parseDuration, parseLabels, parseScalar, parseText, type Parsed } from './score-import-values';
import type { FieldPlan, FolderPlan, FolderRequest, ImportFixedFields, ImportPlan, ImportSource, ScoreState, StoredFolder } from './score-import-plan';
import { ScoreImportRepository } from './score-import.repository';

const FOLDER_NUMBER_MAX = 10;

const FIXED_KEYS = ['composer', 'arranger', 'publisher', 'publisherNumber', 'durationSeconds'] as const;

@Injectable()
export class ScoreImportService {
  constructor(@Inject(ScoreImportRepository) private readonly repo: ScoreImportRepository) {}

  async run(body: ScoreImportBody, access: AccessContext): Promise<ScoreImportResponse> {
    if (!access.has('score.create') || !access.has('score.edit')) throw ProblemException.forbidden();

    const folderRequest = this.folderRequest(body, access);
    const plan = (source: ImportSource) => this.plan(body, access, folderRequest, source);
    const { rows, fields, folders } = body.dryRun ? plan(await this.repo.load(folderRequest)) : await this.repo.importExclusively(folderRequest, plan);

    const ok = rows.filter((r) => !r.failed);
    return {
      dryRun: body.dryRun,
      rows: body.dryRun ? rows.map((r) => ({ ...r, scoreId: null })) : rows,
      summary: {
        create: ok.filter((r) => r.action === 'create').length,
        link: ok.filter((r) => r.action === 'link').length,
        overwrite: ok.filter((r) => r.action === 'overwrite').length,
        skip: ok.filter((r) => r.action === 'skip').length,
        failed: rows.length - ok.length,
        newFolders: folders.filter((f) => f.isNew && f.touched).map((f) => f.name),
        newOptions: fields.reduce((n, f) => n + f.added.size, 0),
      },
    };
  }

  private plan(body: ScoreImportBody, access: AccessContext, folderRequest: FolderRequest | null, source: ImportSource): ImportPlan & { rows: ScoreImportResultRow[] } {
    const fields = this.fieldPlans(body, source.fields);
    this.checkCustomKeys(body.rows, fields);
    const folderPlans = folderRequest ? this.folderPlans(folderRequest, access, source.folders) : new Map<string, FolderPlan>();
    const index = scoreIndex(source.scores);
    const states = new Map<string, ScoreState>();
    const inFile = new Set<string>();
    const rows = body.rows.map((row) => this.planRow(row, fields, folderPlans, index, states, inFile));
    return { rows, fields: [...fields.values()], folders: [...folderPlans.values()], states: [...states.values()] };
  }

  private planRow(
    row: ScoreImportRow,
    fields: Map<string, FieldPlan>,
    folderPlans: Map<string, FolderPlan>,
    index: Map<string, ScoreState[]>,
    states: Map<string, ScoreState>,
    inFile: Set<string>,
  ): ScoreImportResultRow {
    const issues: ScoreImportIssue[] = [];
    const error = (target: string, code: string) => issues.push({ target, code, level: 'error' });
    const warn = (target: string, code: string) => issues.push({ target, code, level: 'warning' });

    const fixed = parseFixedFields(row, error);
    if (!fixed.title && !issues.some((i) => i.target === 'title')) error('title', 'required');
    const { custom, labels } = parseCustomFields(row, fields, error);

    const candidates = (index.get(matchKey(fixed.title)) ?? []).filter(
      (s) => !fixed.composer || !s.fixed.composer || matchKey(s.fixed.composer) === matchKey(fixed.composer),
    );
    const matched = candidates[0];
    if (candidates.length > 1) warn('title', 'ambiguous');
    let action: ScoreImportAction = row.action ?? (matched ? 'link' : 'create');
    if (!matched && (action === 'link' || action === 'overwrite')) action = 'create';
    if (action === 'create') {
      for (const field of fields.values()) {
        if (field.required && custom[field.id] === undefined && !labels.has(field)) error(field.target, 'required');
      }
    }

    const failed = issues.some((i) => i.level === 'error');
    const result: ScoreImportResultRow = {
      line: row.line,
      title: fixed.title || (row.fixed.title ?? '').trim(),
      action,
      failed,
      match: matched ? { id: matched.id, title: matched.fixed.title, composer: matched.fixed.composer, inFile: inFile.has(matched.id) } : null,
      folder: null,
      issues,
      scoreId: null,
    };
    if (failed || action === 'skip') return result;

    for (const [field, found] of labels) custom[field.id] = this.optionIds(field, found);

    let state: ScoreState;
    if (action === 'create' || !matched) {
      state = { id: uuidv7(), fixed, custom, isNew: true, changed: true };
      states.set(state.id, state);
      inFile.add(state.id);
      const key = matchKey(fixed.title);
      index.set(key, [...(index.get(key) ?? []), state]);
    } else {
      state = states.get(matched.id) ?? matched;
      states.set(state.id, state);
      mergeIntoState(state, fixed, custom, action === 'link');
    }
    result.scoreId = state.id;

    const folder = folderPlans.get(matchKey(row.folder?.name ?? ''));
    if (folder) {
      const number = (row.folder?.number ?? '').trim();
      const suffix = (row.folder?.numberSuffix ?? '').trim();
      result.folder = { name: folder.name, number: number + suffix, isNew: folder.isNew };
      planFolderEntry(folder, state.id, number, suffix, warn);
    }
    return result;
  }

  private optionIds(field: FieldPlan, labels: string[]): string | string[] {
    const ids = labels.map((label) => {
      const key = label.toLowerCase();
      let id = field.byLabel.get(key);
      if (!id) {
        id = uuidv7();
        field.byLabel.set(key, id);
        field.added.set(key, id);
        field.options.push({ id, label });
      }
      return id;
    });
    return field.type === 'multiselect' ? ids : ids[0];
  }

  private fieldPlans(body: ScoreImportBody, existing: readonly FieldDef[]): Map<string, FieldPlan> {
    const plans = new Map<string, FieldPlan>();
    const plan = (def: FieldDef, target: string | null): FieldPlan => ({
      ...def,
      options: [...def.options],
      isNew: target !== null,
      target: target ?? `field:${def.id}`,
      added: new Map(),
      byLabel: new Map(def.options.map((o) => [o.label.toLowerCase(), o.id])),
    });
    for (const def of existing) plans.set(def.id, plan(def, null));

    const names = new Set(existing.map((f) => f.name.toLowerCase()));
    const keys = new Set<string>();
    const errors: ValidationError[] = [];
    for (const [i, field] of body.newFields.entries()) {
      if (keys.has(field.key)) errors.push({ path: `/body/newFields/${i}/key`, code: 'duplicate' });
      if (names.has(field.name.toLowerCase())) throw ProblemException.conflict('name-taken');
      keys.add(field.key);
      names.add(field.name.toLowerCase());
      const key = SCORE_IMPORT_NEW_FIELD_PREFIX + field.key;
      plans.set(key, plan({ id: uuidv7(), name: field.name, type: field.type, required: false, options: [] }, key));
    }
    if (errors.length) throw ProblemException.validation(errors);
    return plans;
  }

  private checkCustomKeys(rows: readonly ScoreImportRow[], fields: Map<string, FieldPlan>): void {
    const errors: ValidationError[] = [];
    for (const [i, row] of rows.entries()) {
      for (const key of Object.keys(row.custom)) {
        if (!fields.has(key)) errors.push({ path: `/body/rows/${i}/custom/${key}`, code: 'unknown_field' });
      }
      if (errors.length >= 20) break;
    }
    if (errors.length) throw ProblemException.validation(errors);
  }

  private folderRequest(body: ScoreImportBody, access: AccessContext): FolderRequest | null {
    const names = new Map<string, string>();
    for (const row of body.rows) {
      const name = (row.folder?.name ?? '').trim();
      if (name && row.action !== 'skip' && !names.has(matchKey(name))) names.set(matchKey(name), name.slice(0, 100));
    }
    if (!names.size) return null;

    const ensembleId = body.folderEnsembleId;
    if (!ensembleId) throw ProblemException.validation([{ path: '/body/folderEnsembleId', code: 'required' }]);
    if (!access.has('folder.view', ensembleId)) throw ProblemException.notFound('Unknown ensemble');
    if (!access.has('folder.edit', ensembleId)) throw ProblemException.forbidden();
    return { ensembleId, names };
  }

  private folderPlans({ ensembleId, names }: FolderRequest, access: AccessContext, stored: readonly StoredFolder[]): Map<string, FolderPlan> {
    const existing = new Map(stored.map((folder) => [matchKey(folder.name), folder]));
    const plans = new Map<string, FolderPlan>();
    for (const [key, name] of names) {
      const found = existing.get(key);
      const entries = found?.entries ?? [];
      plans.set(key, {
        id: found?.id ?? uuidv7(),
        ensembleId,
        name: found?.name ?? name,
        isNew: !found,
        touched: false,
        entries: new Map(entries.map((e) => [e.scoreId, numberKey(e.number, e.numberSuffix)])),
        numbers: new Map(entries.map((e) => [numberKey(e.number, e.numberSuffix), e.scoreId])),
        added: [],
      });
    }
    if ([...plans.values()].some((f) => f.isNew) && !access.has('folder.create', ensembleId)) throw ProblemException.forbidden();
    return plans;
  }
}

function scoreIndex(stored: ImportSource['scores']): Map<string, ScoreState[]> {
  const index = new Map<string, ScoreState[]>();
  for (const score of stored) appendTo(index, matchKey(score.fixed.title), { ...score, isNew: false, changed: false });
  return index;
}

function take<T>(result: Parsed<T>, target: string, error: (target: string, code: string) => void): T | null {
  if (result.code) {
    error(target, result.code);
    return null;
  }
  return result.value ?? null;
}

type ReportIssue = (target: string, code: string) => void;

function parseFixedFields(row: ScoreImportRow, error: ReportIssue): ImportFixedFields {
  const text = (key: keyof ImportFixedFields, max: number) => take(parseText(row.fixed[key as 'title'], max), key, error);
  return {
    title: text('title', 200) ?? '',
    composer: text('composer', 200),
    arranger: text('arranger', 200),
    publisher: text('publisher', 200),
    publisherNumber: text('publisherNumber', 100),
    durationSeconds: take(parseDuration(row.fixed.duration), 'duration', error),
  };
}

function parseCustomFields(row: ScoreImportRow, fields: Map<string, FieldPlan>, error: ReportIssue) {
  const custom: Record<string, unknown> = {};
  const labels = new Map<FieldPlan, string[]>();
  for (const [key, raw] of Object.entries(row.custom)) {
    const field = fields.get(key);
    if (!field) continue;
    if (field.type === 'select' || field.type === 'multiselect') {
      const found = parseLabels(raw, field.type === 'multiselect');
      if (found.length) labels.set(field, found);
    } else {
      const value = take(parseScalar(field.type, raw), field.target, error);
      if (value !== null) custom[field.id] = value;
    }
  }
  return { custom, labels };
}

function mergeIntoState(state: ScoreState, fixed: ImportFixedFields, custom: Record<string, unknown>, onlyEmpty: boolean): void {
  for (const key of FIXED_KEYS) {
    const value = fixed[key];
    if (value === null || (onlyEmpty && state.fixed[key] !== null) || state.fixed[key] === value) continue;
    (state.fixed as Record<string, unknown>)[key] = value;
    state.changed = true;
  }
  if (!onlyEmpty && fixed.title !== state.fixed.title) {
    state.fixed.title = fixed.title;
    state.changed = true;
  }
  for (const [id, value] of Object.entries(custom)) {
    if (onlyEmpty && state.custom[id] !== undefined) continue;
    if (JSON.stringify(state.custom[id]) === JSON.stringify(value)) continue;
    state.custom[id] = value;
    state.changed = true;
  }
}

function planFolderEntry(folder: FolderPlan, scoreId: string, number: string, suffix: string, warn: ReportIssue): void {
  const key = numberKey(number, suffix);
  const existing = folder.entries.get(scoreId);
  if (existing !== undefined) {
    if (existing !== key) warn('folder', 'folder-other-number');
  } else if (!number) {
    warn('folder', 'folder-number-missing');
  } else if (number.length > FOLDER_NUMBER_MAX) {
    warn('folder', 'folder-number-invalid');
  } else if (suffix.length > 1) {
    warn('folder', 'folder-number-suffix-invalid');
  } else if (folder.numbers.has(key)) {
    warn('folder', 'folder-number-taken');
  } else {
    folder.entries.set(scoreId, key);
    folder.numbers.set(key, scoreId);
    folder.added.push({ scoreId, number, numberSuffix: suffix || null });
    folder.touched = true;
  }
}

function numberKey(number: string, suffix: string | null): string {
  return JSON.stringify([number, suffix ?? '']);
}
