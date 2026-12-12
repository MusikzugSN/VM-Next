import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  CONSENT_TARGET_PREFIX,
  FIELD_TARGET_PREFIX,
  EXITED_STATUS_KEY,
  IMPORT_DATE_FIELDS,
  IMPORT_FIELDS,
  IMPORT_LIMITS,
  IMPORT_MODES,
  IMPORT_UPDATE_FIELDS,
  IMPORT_VALUE_FIELDS,
  MEMBER_GENDERS,
  type CreateImportFieldsBody,
  type CreateImportFieldsResponse,
  type ImportCommitResponse,
  type ImportField,
  type ImportHistoryResponse,
  type ImportMappingResponse,
  type ImportMode,
  type ImportUploadBody,
  type CreateMemberBody,
  type ImportPreviewQuery,
  type ImportPreviewResponse,
  type ImportUploadResponse,
  type Permission,
  type ResolveImportRowBody,
  type SetImportMappingBody,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members, type ImportMappingData } from '../db/schema';
import { RetentionService } from '../member-settings/retention.service';
import { StatuteService } from '../member-settings/statute.service';
import { MembersService } from '../members/members.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { toImportTable } from './import-table';
import { evaluateRows, type EvaluatedRow, type ImportContext } from './import-rows';
import { CONSENT_ALIASES, GENDER_ALIASES, IMPORT_FIELD_LABELS, IMPORT_HEADER_ALIASES, consentHeader } from './import-texts';
import { MaintenanceService } from '../privacy/maintenance.service';
import type { FieldDef } from '../common/custom-fields';
import { MemberFieldsRepository, type MemberFieldDef } from '../member-settings/member-fields.repository';
import { MemberFieldsService } from '../member-settings/member-fields.service';
import { fieldTarget, optionLabels, splitMulti, suggestFieldType, suggestOption } from './import-custom-fields';
import { MemberImportRepository, type ImportRunRow } from './member-import.repository';

export const STALLED_COMMIT_MINUTES = 30;
const norm = (value: string) => value.trim().toLocaleLowerCase('de').replace(/\s+/g, ' ');

const MODE_PERMISSIONS = { create: 'member.create', update: 'member.write' } as const satisfies Record<ImportMode, Permission>;

@Injectable()
export class MemberImportService implements OnModuleInit {
  constructor(
    @Inject(MemberImportRepository) private readonly repo: MemberImportRepository,
    @Inject(MembersService) private readonly members: MembersService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(RetentionService) private readonly retention: RetentionService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
    @Inject(MaintenanceService) private readonly maintenance: MaintenanceService,
    @Inject(MemberFieldsRepository) private readonly fieldValues: MemberFieldsRepository,
    @Inject(MemberFieldsService) private readonly fields: MemberFieldsService,
  ) {}

  onModuleInit(): void {
    this.maintenance.register('stalledImportsReleased', () => this.releaseStalled());
  }

  async upload(access: AccessContext, user: AccessUser, body: ImportUploadBody): Promise<ImportUploadResponse> {
    this.assertMode(access, body.mode);
    const table = toImportTable(body.columns, body.rows);
    if (!table.rows.length) throw new ProblemException(400, 'import-invalid-file', 'No data row');
    const runId = uuidv7();
    await this.repo.createRun({ id: runId, mode: body.mode, fileName: body.fileName, columns: table.columns, createdBy: user.id, createdByName: user.name }, table.rows);
    return { runId, columns: table.columns, rowCount: table.rows.length };
  }

  async mapping(access: AccessContext, user: AccessUser, runId: string): Promise<ImportMappingResponse> {
    const run = await this.ownRun(access, user, runId);
    const rows = await this.repo.rows(runId);
    const options = await this.options(access, run.mode as ImportMode);
    const saved = await this.repo.savedMapping();
    const targets = this.targets(run.mode as ImportMode, options.consentTypes, options.customFields);
    const mapping: ImportMappingData = run.mapping ?? { columns: {}, valueMapping: {} };
    const suggested = new Set<string>();
    const columns = run.columns.map((header, index) => {
      const target = run.mapping ? (mapping.columns[index] ?? null) : this.suggestOnce(suggested, this.suggest(header, saved?.columns[norm(header)], targets.map((t) => t.key), options.consentTypes, options.customFields));
      const values = rows.map((r) => (r.raw[index] ?? '').trim()).filter(Boolean);
      const distinct = [...new Set(values.flatMap((v) => (target === 'ensembles' || this.isMulti(target, options.customFields) ? splitMulti(v) : [v])))].slice(0, IMPORT_LIMITS.distinctValues);
      return { index, header, target, samples: values.slice(0, 3), distinct, suggestedType: suggestFieldType(values) };
    });
    const valueMapping: Record<string, Record<string, string | null>> = {};
    for (const column of columns) {
      const field = column.target?.startsWith(CONSENT_TARGET_PREFIX) ? 'consent' : (column.target as string | null);
      if (!field || !(IMPORT_VALUE_FIELDS as readonly string[]).concat('consent').includes(field) && !this.optionField(field, options.customFields)) continue;
      const table = (valueMapping[field] ??= {});
      const allowed = field === 'ensembles' ? new Set(options.ensembles.map((e) => e.id)) : null;
      const usable = (id: string | null | undefined) => (id === undefined || id === null || !allowed || allowed.has(id) ? id : undefined);
      for (const value of column.distinct) table[value] = usable(mapping.valueMapping[field]?.[value]) ?? usable(saved?.valueMapping[field]?.[value]) ?? this.suggestValue(field, value, options);
    }
    return {
      runId,
      mode: run.mode as ImportMode,
      fileName: run.fileName,
      rowCount: rows.length,
      columns,
      targets,
      values: {
        gender: MEMBER_GENDERS.map((g) => ({ value: g, label: g })),
        status: options.statuses.map((s) => ({ value: s.key, label: s.name })),
        model: options.models.map((m) => ({ value: m.key, label: m.name })),
        ensembles: options.ensembles.map((e) => ({ value: e.id, label: e.name })),
        consent: [
          { value: 'yes', label: 'yes' },
          { value: 'no', label: 'no' },
        ],
        fields: Object.fromEntries(options.customFields.filter((d) => d.options.length).map((d) => [fieldTarget(d.id), d.options.map((o) => ({ value: o.id, label: o.label }))])),
      },
      valueMapping,
      canCreateFields: access.has('member.settings'),
    };
  }

  async setMapping(access: AccessContext, user: AccessUser, runId: string, body: SetImportMappingBody): Promise<ImportPreviewResponse> {
    const run = await this.ownRun(access, user, runId);
    if (run.state !== 'uploaded' && run.state !== 'validated') throw ProblemException.conflict('import-not-ready', 'Run already committed');
    const options = await this.options(access, run.mode as ImportMode);
    const allowed = new Set(this.targets(run.mode as ImportMode, options.consentTypes, options.customFields).map((t) => t.key));
    const errors: { path: string; code: string }[] = [];
    const used = new Set<string>();
    body.columns.forEach((c, i) => {
      if (c.index >= run.columns.length) errors.push({ path: `/body/columns/${i}/index`, code: 'invalid_value' });
      if (!c.target) return;
      if (!allowed.has(c.target) || used.has(c.target)) errors.push({ path: `/body/columns/${i}/target`, code: 'invalid_value' });
      used.add(c.target);
    });
    const required = run.mode === 'create' ? ['firstName', 'lastName'] : [];
    for (const field of required) if (!used.has(field)) errors.push({ path: '/body/columns', code: `missing_${field}` });
    if (run.mode === 'update' && !used.has('memberNumber') && !(used.has('firstName') && used.has('lastName') && used.has('birthDate'))) errors.push({ path: '/body/columns', code: 'missing_match' });
    if (errors.length) throw ProblemException.validation(errors);
    const mapping: ImportMappingData = { columns: Object.fromEntries(body.columns.map((c) => [c.index, c.target])), valueMapping: body.valueMapping };
    await this.repo.setMapping(runId, mapping);
    if (body.saveMapping) {
      const saved = (await this.repo.savedMapping()) ?? { columns: {}, valueMapping: {} };
      for (const c of body.columns) saved.columns[norm(run.columns[c.index])] = c.target;
      for (const [field, table] of Object.entries(body.valueMapping)) saved.valueMapping[field] = { ...(saved.valueMapping[field] ?? {}), ...table };
      await this.repo.saveMapping(saved);
    }
    return this.preview(access, user, runId, { filter: 'all' });
  }

  async createFields(access: AccessContext, user: AccessUser, runId: string, body: CreateImportFieldsBody): Promise<CreateImportFieldsResponse> {
    const run = await this.ownRun(access, user, runId);
    if (run.state !== 'uploaded' && run.state !== 'validated') throw ProblemException.conflict('import-not-ready', 'Run already committed');
    const seen = new Set<number>();
    const errors = body.fields.flatMap((f, i) => {
      const invalid = f.index >= run.columns.length || seen.has(f.index);
      seen.add(f.index);
      return invalid ? [{ path: `/body/fields/${i}/index`, code: 'invalid_value' }] : [];
    });
    if (errors.length) throw ProblemException.validation(errors);
    const rows = await this.repo.rows(runId);
    const valuesOf = (index: number) => rows.map((r) => (r.raw[index] ?? '').trim()).filter(Boolean);
    const created = await this.fields.createMany(
      body.fields.map((f) => ({ name: f.name, type: f.type, required: false, purpose: f.purpose, options: optionLabels(f.type, valuesOf(f.index)) })),
      (i) => `/body/fields/${i}`,
    );
    return {
      mapping: await this.mapping(access, user, runId),
      created: body.fields.map((f, i) => {
        const options = created[i].options;
        const parts = [...new Set(valuesOf(f.index).flatMap((v) => (f.type === 'multiselect' ? splitMulti(v) : [v])))];
        const valueMapping = options.length ? Object.fromEntries(parts.map((v) => [v, options.find((o) => norm(o.label) === norm(v))?.id ?? null])) : {};
        return { index: f.index, target: fieldTarget(created[i].id), valueMapping };
      }),
    };
  }

  async preview(access: AccessContext, user: AccessUser, runId: string, query: ImportPreviewQuery): Promise<ImportPreviewResponse> {
    const run = await this.ownRun(access, user, runId);
    if (!run.mapping) throw ProblemException.conflict('import-not-ready', 'Mapping missing');
    const { rows, context } = await this.evaluate(access, run);
    const counts = { ok: 0, error: 0, duplicate: 0, unmatched: 0, unchanged: 0, skipped: 0, families: 0 };
    for (const row of rows) counts[row.state]++;
    const groups = new Map<string, EvaluatedRow[]>();
    for (const row of rows) if (row.familyKey) groups.set(row.familyKey, [...(groups.get(row.familyKey) ?? []), row]);
    counts.families = groups.size;
    const filtered = rows.filter((r) => query.filter === 'all' || (query.filter === 'family' ? !!r.familyKey : r.state === query.filter));
    const familyModel = context.familyModelKey ? (await this.statute.at(context.today)).models.find((m) => m.key === context.familyModelKey) : undefined;
    return {
      runId,
      mode: run.mode as ImportMode,
      state: run.state === 'committing' ? 'validated' : (run.state as ImportPreviewResponse['state']),
      counts,
      families: [...groups].map(([key, group]) => ({ key, address: [group[0].data?.fields.street, `${group[0].data?.fields.postalCode} ${group[0].data?.fields.city}`].join(', '), names: group.map((r) => r.name), accepted: context.acceptedFamilies[key] ?? false })),
      familyModel: familyModel ? { key: familyModel.key, name: familyModel.name } : null,
      rows: filtered.map((r) => ({
        id: r.id,
        rowNumber: r.rowNumber,
        state: r.state,
        name: r.name,
        values: r.values,
        errors: r.errors,
        warnings: r.warnings,
        duplicateOf: r.duplicateOf ? { id: r.duplicateOf.id, name: `${r.duplicateOf.firstName} ${r.duplicateOf.lastName}`, memberNumber: r.duplicateOf.memberNumber } : null,
        matched: r.matched ? { id: r.matched.id, name: `${r.matched.firstName} ${r.matched.lastName}`, memberNumber: r.matched.memberNumber } : null,
        changes: r.changes,
        familyKey: r.familyKey,
      })),
    };
  }

  async resolveRow(access: AccessContext, user: AccessUser, runId: string, body: ResolveImportRowBody): Promise<ImportPreviewResponse> {
    const run = await this.ownRun(access, user, runId);
    if (run.state !== 'validated') throw ProblemException.conflict('import-not-ready', 'Run not in preview');
    const row = await this.repo.row(runId, body.rowId);
    if (!row) throw ProblemException.notFound();
    if (body.action === 'skip') await this.repo.updateRow(runId, body.rowId, { skipped: true });
    else if (body.action === 'include') await this.repo.updateRow(runId, body.rowId, { skipped: false, included: true });
    else {
      const options = await this.options(access, run.mode as ImportMode);
      const targets = new Set(this.targets(run.mode as ImportMode, options.consentTypes, options.customFields).map((t) => t.key as string));
      if (Object.keys(body.values).some((k) => !targets.has(k))) throw ProblemException.validation([{ path: '/body/values', code: 'invalid_value' }]);
      await this.repo.updateRow(runId, body.rowId, { edits: { ...(row.edits ?? {}), ...body.values }, skipped: false });
    }
    return this.preview(access, user, runId, { filter: 'all' });
  }

  async acceptFamily(access: AccessContext, user: AccessUser, runId: string, key: string, accept: boolean): Promise<ImportPreviewResponse> {
    const run = await this.ownRun(access, user, runId);
    if (run.state !== 'validated' || run.mode !== 'create') throw ProblemException.conflict('import-not-ready', 'Run not in preview');
    await this.repo.setFamily(runId, key, accept);
    return this.preview(access, user, runId, { filter: 'all' });
  }

  async commit(access: AccessContext, user: AccessUser, runId: string): Promise<ImportCommitResponse> {
    const run = await this.ownRun(access, user, runId);
    const { rows, context } = await this.evaluate(access, run);
    if (rows.some((r) => r.state === 'error' || r.state === 'duplicate')) throw ProblemException.conflict('import-not-ready', 'Rows with errors or duplicates left');
    const claimedAt = new Date();
    if (!(await this.repo.claimCommit(runId, claimedAt))) throw ProblemException.conflict('import-not-ready', 'Run not in preview');
    const results: { rowId: string; memberId: string; previous: Record<string, string | null> | null }[] = [];
    try {
      if (run.mode === 'create') await this.commitCreate(access, user, run, rows, context, results);
      else await this.commitUpdate(user, rows, context.customFields ?? [], results);
    } catch (error) {
      await this.abandonCommit(run, claimedAt);
      throw error;
    }
    const { importRollbackDays } = await this.retention.get();
    const rollbackUntil = new Date(Date.now() + importRollbackDays * 86_400_000);
    const counts = { created: run.mode === 'create' ? results.length : 0, updated: run.mode === 'update' ? results.length : 0 };
    await this.repo.finishCommit(runId, results, counts, rollbackUntil);
    this.audit.change({ field: 'import', oldValue: null, newValue: `${run.fileName}: ${counts.created} created, ${counts.updated} updated`, memberId: null });
    return { ...counts, skipped: rows.filter((r) => r.state === 'skipped' || r.state === 'unmatched' || r.state === 'unchanged').length, memberIds: results.map((r) => r.memberId), rollbackUntil: rollbackUntil.toISOString() };
  }

  async rollback(access: AccessContext, user: AccessUser, runId: string): Promise<void> {
    const run = await this.ownRun(access, user, runId);
    if (run.state !== 'committed' || !run.committedAt || !run.rollbackUntil) throw ProblemException.conflict('import-not-ready', 'Run not committed');
    if (run.rollbackUntil.getTime() < Date.now()) throw new ProblemException(409, 'import-rollback-blocked', 'Rollback period is over');
    const rows = (await this.repo.rowsWithMembers(runId)).filter((r): r is typeof r & { memberId: string } => !!r.memberId);
    const memberIds = rows.map((r) => r.memberId);
    const edited = [...new Set([...(await this.repo.editedAfter(memberIds, run.committedAt)), ...(run.mode === 'create' ? await this.repo.referencedByOthers(memberIds) : [])])];
    if (edited.length) throw new ProblemException(409, 'import-rollback-blocked', 'Members were changed after the import', edited.map((id) => ({ path: `/members/${id}`, code: 'edited' })));
    const done =
      run.mode === 'create'
        ? await this.repo.rollbackCreated(runId, memberIds)
        : await this.repo.rollbackUpdated(
            runId,
            rows.map((r) => ({ memberId: r.memberId, previous: r.previous ?? {} })),
            { from: run.createdAt, to: run.committedAt },
          );
    if (!done) throw ProblemException.conflict('import-not-ready', 'Run not committed');
    this.audit.change({ field: 'import', oldValue: run.fileName, newValue: 'rolled back', memberId: null });
  }

  async history(access: AccessContext): Promise<ImportHistoryResponse> {
    this.assertImporter(access);
    const runs = await this.repo.history(access.isAdmin ? null : access.userId);
    const now = Date.now();
    return {
      items: runs
        .map((r) => ({
          id: r.id,
          mode: r.mode as ImportMode,
          fileName: r.fileName,
          state: r.state === 'committing' ? 'validated' : (r.state as ImportHistoryResponse['items'][number]['state']),
          createdAt: r.createdAt.toISOString(),
          createdBy: r.createdByName,
          committedAt: r.committedAt?.toISOString() ?? null,
          rollbackUntil: r.rollbackUntil?.toISOString() ?? null,
          counts: { created: r.created, updated: r.updated },
          canRollback: r.state === 'committed' && !!r.rollbackUntil && r.rollbackUntil.getTime() > now,
        })),
    };
  }

  async releaseStalled(runIds?: readonly string[]): Promise<number> {
    const before = new Date(Date.now() - STALLED_COMMIT_MINUTES * 60_000);
    let released = 0;
    for (const runId of runIds ?? (await this.repo.stalledRuns(before))) {
      const since = await this.repo.claimStalled(runId, before);
      const run = since ? await this.repo.run(runId) : null;
      if (!since || !run) continue;
      await this.abandonCommit(run, since);
      released++;
    }
    return released;
  }

  private async abandonCommit(run: ImportRunRow, since: Date): Promise<void> {
    if (run.mode === 'create') await this.repo.deleteCreated(await this.repo.createdByRun(run.id));
    else {
      const rows = (await this.repo.rowsWithMembers(run.id)).filter((r): r is typeof r & { memberId: string } => !!r.memberId);
      await this.repo.restoreUpdated(rows.map((r) => ({ memberId: r.memberId, previous: r.previous ?? {} })), { from: since, to: new Date() });
    }
    await this.repo.releaseCommit(run.id);
  }

  private async commitCreate(access: AccessContext, user: AccessUser, run: ImportRunRow, rows: EvaluatedRow[], context: ImportContext, results: { rowId: string; memberId: string; previous: Record<string, string | null> | null }[]): Promise<void> {
    const familyMemberships = new Map<string, string>();
    for (const row of rows) {
      if (row.state !== 'ok' || !row.data) continue;
      const d = row.data;
      const family = row.familyKey && context.acceptedFamilies[row.familyKey] && context.familyModelKey ? row.familyKey : null;
      const joinId = family ? familyMemberships.get(family) : undefined;
      const membership = joinId ? { kind: 'join' as const, membershipId: joinId } : family ? { kind: 'new' as const, modelKey: context.familyModelKey as string } : d.modelKey ? { kind: 'new' as const, modelKey: d.modelKey } : null;
      const result = await this.members
        .create(
          access,
          user.id,
          {
            ...d.fields,
            ensembleIds: d.ensembleIds,
            statusKey: d.statusKey,
            guardians: d.guardian ? [{ kind: 'person', ...d.guardian }] : [],
            membership,
            customFields: d.customFields as CreateMemberBody['customFields'],
          },
          { origin: `import:${run.id}`, memberNumber: d.memberNumber, statusFrom: d.statusFrom, enforceRequiredFields: false, ownMembership: !!joinId },
        )
        .catch((error: unknown) => {
          if (error instanceof ProblemException) throw new ProblemException(409, 'import-not-ready', `Row ${row.rowNumber}: ${error.message}`, error.errors?.map((e) => ({ path: `/rows/${row.rowNumber}${e.path.replace(/^\/body/, '')}`, code: e.code })));
          throw error;
        });
      await this.repo.recordRow(row.id, result.id, null);
      if (family && !joinId) {
        const membershipId = await this.repo.membershipOf(result.id);
        if (membershipId) familyMemberships.set(family, membershipId);
      }
      await this.recordConsents(result.id, user.id, d.consents, d.consentDate);
      results.push({ rowId: row.id, memberId: result.id, previous: null });
    }
  }

  private async commitUpdate(user: AccessUser, rows: EvaluatedRow[], customFields: readonly FieldDef[], results: { rowId: string; memberId: string; previous: Record<string, string | null> | null }[]): Promise<void> {
    const names = new Map(customFields.map((d) => [fieldTarget(d.id), d.name]));
    for (const row of rows) {
      if (row.state !== 'ok' || !row.matched || !row.data) continue;
      const master = row.changes.filter((c) => !c.field.startsWith(CONSENT_TARGET_PREFIX) && !c.field.startsWith(FIELD_TARGET_PREFIX));
      const custom = row.changes.filter((c) => c.field.startsWith(FIELD_TARGET_PREFIX));
      const changes = Object.fromEntries(master.map((c) => [c.field, c.after]));
      const customChanges = Object.fromEntries(custom.map((c) => { const id = c.field.slice(FIELD_TARGET_PREFIX.length); return [id, row.data?.customFields[id] ?? null]; }));
      const previous = master.length || custom.length ? await this.repo.updateMember(row.matched.id, changes, customChanges) : {};
      if (previous === null) continue;
      await this.repo.recordRow(row.id, row.matched.id, previous);
      this.audit.diff(Object.fromEntries(master.map((c) => [c.field, previous[c.field] ?? null])), changes, { memberId: row.matched.id });
      for (const c of custom) this.audit.change({ field: `custom.${names.get(c.field) ?? c.field}`, oldValue: c.before, newValue: c.after, memberId: row.matched.id });
      await this.recordConsents(row.matched.id, user.id, row.data.consents, row.data.consentDate);
      results.push({ rowId: row.id, memberId: row.matched.id, previous });
    }
  }

  private async recordConsents(memberId: string, userId: string, consents: readonly { consentTypeId: string; decision: 'granted' | 'revoked' }[], decidedOn: string | null): Promise<void> {
    if (!decidedOn) return;
    for (const consent of consents) {
      const recorded = await this.consents.record({ memberId, consentTypeId: consent.consentTypeId, decision: consent.decision, form: 'import', decidedOn, grantedByName: null, recordedBy: userId });
      if (recorded === 'recorded') this.audit.change({ field: `consent.${consent.consentTypeId}`, oldValue: null, newValue: consent.decision, memberId });
    }
  }

  private async evaluate(access: AccessContext, run: ImportRunRow) {
    const options = await this.options(access, run.mode as ImportMode);
    const today = this.scope.today();
    const context: ImportContext = {
      mode: run.mode as ImportMode,
      mapping: run.mapping ?? { columns: {}, valueMapping: {} },
      today,
      statusKeys: options.statuses.map((s) => s.key),
      defaultStatusKey: options.statuses[0]?.key ?? 'active',
      modelKeys: options.models.map((m) => m.key),
      familyModelKey: options.models.find((m) => m.group)?.key ?? null,
      ensembleIds: options.ensembles.map((e) => e.id),
      consentTypeIds: options.consentTypes.map((t) => t.id),
      existing: await this.repo.existing(this.scope.condition(access, run.mode === 'update' ? 'member.write' : 'member.read', members.id)),
      acceptedFamilies: run.families ?? {},
      takenNumbers: await this.repo.takenNumbers(),
      customFields: options.customFields,
    };
    if (run.mode === 'update') context.existingCustomValues = await this.fieldValues.valuesOf(context.existing.map((m) => m.id));
    return { rows: evaluateRows(await this.repo.rows(run.id), context), context };
  }

  private async options(access: AccessContext, mode: ImportMode) {
    const content = await this.statute.at(this.scope.today());
    const ensembles = await this.repo.ensembleNames(access.isAdmin ? 'all' : access.ensemblesWith(MODE_PERMISSIONS[mode]));
    return {
      statuses: content.statuses.filter((s) => s.key !== EXITED_STATUS_KEY),
      models: content.models,
      ensembles,
      consentTypes: (await this.consents.types()).filter((t) => t.archivedAt === null).map((t) => ({ id: t.id, name: t.name })),
      customFields: await this.fieldValues.definitions(),
    };
  }

  private targets(mode: ImportMode, consentTypes: readonly { id: string; name: string }[], customFields: readonly MemberFieldDef[]): ImportMappingResponse['targets'] {
    const fields = mode === 'update' ? IMPORT_FIELDS.filter((f) => (IMPORT_UPDATE_FIELDS as readonly string[]).includes(f)) : IMPORT_FIELDS;
    return [
      ...fields.map((key) => ({
        key,
        kind: (IMPORT_DATE_FIELDS as readonly string[]).includes(key) ? ('date' as const) : (IMPORT_VALUE_FIELDS as readonly string[]).includes(key) ? ('value' as const) : ('text' as const),
        required: mode === 'create' && (key === 'firstName' || key === 'lastName'),
        label: null,
        fieldType: null,
      })),
      ...consentTypes.map((t) => ({ key: `${CONSENT_TARGET_PREFIX}${t.id}`, kind: 'consent' as const, required: false, label: t.name, fieldType: null })),
      ...customFields.map((d) => ({ key: fieldTarget(d.id), kind: 'custom' as const, required: false, label: d.name, fieldType: d.type })),
    ];
  }

  private suggestOnce(used: Set<string>, target: string | null): string | null {
    if (!target || used.has(target)) return null;
    used.add(target);
    return target;
  }

  private suggest(header: string, saved: string | null | undefined, allowed: readonly string[], consentTypes: readonly { id: string; name: string }[], customFields: readonly MemberFieldDef[]): string | null {
    if (saved !== undefined) return saved && allowed.includes(saved) ? saved : null;
    const h = norm(header);
    const field = (Object.entries(IMPORT_HEADER_ALIASES) as [ImportField, readonly string[]][]).find(([key, aliases]) => norm(IMPORT_FIELD_LABELS[key]) === h || aliases.includes(h))?.[0];
    if (field && allowed.includes(field)) return field;
    const consent = consentTypes.find((t) => h === norm(t.name) || h === norm(consentHeader(t.name)));
    if (consent) return `${CONSENT_TARGET_PREFIX}${consent.id}`;
    const custom = customFields.find((d) => norm(d.name) === h);
    return custom ? fieldTarget(custom.id) : null;
  }

  private suggestValue(field: string, value: string, options: Awaited<ReturnType<MemberImportService['options']>>): string | null {
    const v = norm(value);
    if (field === 'gender') return GENDER_ALIASES[v] ?? null;
    if (field === 'consent') return CONSENT_ALIASES[v] ?? null;
    if (field === 'status') return options.statuses.find((s) => norm(s.name) === v || s.key === v)?.key ?? null;
    if (field === 'model') return options.models.find((m) => norm(m.name) === v || m.key === v)?.key ?? null;
    if (field === 'ensembles') return options.ensembles.find((e) => norm(e.name) === v)?.id ?? null;
    const def = this.optionField(field, options.customFields);
    return def ? suggestOption(def, value) : null;
  }

  private optionField(target: string | null, customFields: readonly MemberFieldDef[]): MemberFieldDef | undefined {
    if (!target?.startsWith(FIELD_TARGET_PREFIX)) return undefined;
    return customFields.find((d) => fieldTarget(d.id) === target && (d.type === 'select' || d.type === 'multiselect'));
  }

  private isMulti(target: string | null, customFields: readonly MemberFieldDef[]): boolean {
    return this.optionField(target, customFields)?.type === 'multiselect';
  }

  private async ownRun(access: AccessContext, user: AccessUser, runId: string): Promise<ImportRunRow> {
    this.assertImporter(access);
    const found = await this.repo.run(runId);
    if (!found || (!access.isAdmin && found.createdBy !== user.id)) throw ProblemException.notFound();
    this.assertMode(access, found.mode as ImportMode);
    if (found.state !== 'committing' || !(await this.releaseStalled([runId]))) return found;
    return (await this.repo.run(runId)) ?? found;
  }

  private assertImporter(access: AccessContext): void {
    if (!IMPORT_MODES.some((mode) => access.anyEnsemble.has(MODE_PERMISSIONS[mode]))) throw ProblemException.forbidden();
  }

  private assertMode(access: AccessContext, mode: ImportMode): void {
    if (!access.anyEnsemble.has(MODE_PERMISSIONS[mode])) throw ProblemException.forbidden();
  }

}
