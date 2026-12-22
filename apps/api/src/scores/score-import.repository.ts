import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { isLockTimeout } from '../db/db-errors';
import { FIELD_ENTITY, fieldDefinitions, fieldOptions, folderEntries, folders, scoreImportLock, scores } from '../db/schema';
import { nextPosition } from '../db/table-helpers';
import { folderNumberSortKey } from '../folders/folder-number';
import { assertActiveEnsemble } from '../library/library-helpers';
import { FieldsRepository } from './fields.repository';
import type { FieldPlan, FolderPlan, FolderRequest, ImportPlan, ImportSource, ScoreState, StoredFolder } from './score-import-plan';
import { matchKey } from './score-import-values';
import { ScoresRepository } from './scores.repository';

const INSERT_CHUNK = 500;

@Injectable()
export class ScoreImportRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(FieldsRepository) private readonly fields: FieldsRepository,
    @Inject(ScoresRepository) private readonly scoreRows: ScoresRepository,
  ) {}

  async load(folderRequest: FolderRequest | null, db: Database | Tx = this.db): Promise<ImportSource> {
    const fields = await this.fields.list(db);
    const storedFolders = folderRequest ? await this.loadFolders(folderRequest, db) : [];
    const rows = await db.select().from(scores).orderBy(scores.createdAt, scores.id);
    const customValues = await this.scoreRows.customValuesOf(rows.map((r) => r.id), db);
    return {
      fields,
      folders: storedFolders,
      scores: rows.map(({ id, title, composer, arranger, publisher, publisherNumber, durationSeconds }) => ({
        id,
        fixed: { title, composer, arranger, publisher, publisherNumber, durationSeconds },
        custom: { ...(customValues.get(id) ?? {}) },
      })),
    };
  }

  async importExclusively<T extends ImportPlan>(folderRequest: FolderRequest | null, plan: (source: ImportSource) => T): Promise<T> {
    return this.db.transaction(async (tx) => {
      await lockImports(tx);
      const planned = plan(await this.load(folderRequest, tx));
      await this.writeFields(tx, planned.fields);
      await this.writeNewFolders(tx, planned.folders);
      await this.writeScores(tx, planned.states);
      await this.writeFolderEntries(tx, planned.folders);
      return planned;
    });
  }

  private async loadFolders({ ensembleId, names }: FolderRequest, db: Database | Tx): Promise<StoredFolder[]> {
    await assertActiveEnsemble(db, ensembleId, '/body/folderEnsembleId');
    const rows = await db.select({ id: folders.id, name: folders.name }).from(folders).where(eq(folders.ensembleId, ensembleId));
    const wanted = rows.filter((r) => names.has(matchKey(r.name)));
    if (!wanted.length) return [];
    const entries = await db
      .select({ folderId: folderEntries.folderId, scoreId: folderEntries.scoreId, number: folderEntries.number, numberSuffix: folderEntries.numberSuffix })
      .from(folderEntries)
      .where(inArray(folderEntries.folderId, wanted.map((r) => r.id)));
    return wanted.map((folder) => ({ ...folder, entries: entries.filter((e) => e.folderId === folder.id) }));
  }

  private async writeFields(tx: Tx, fields: readonly FieldPlan[]): Promise<void> {
    let position = await nextPosition(tx, fieldDefinitions.position, eq(fieldDefinitions.entity, FIELD_ENTITY.score));
    for (const field of fields) {
      if (field.isNew) await tx.insert(fieldDefinitions).values({ id: field.id, entity: FIELD_ENTITY.score, name: field.name, type: field.type, required: false, position: position++ });
      if (!field.added.size) continue;
      const addedIds = new Set(field.added.values());
      const first = await nextPosition(tx, fieldOptions.position, eq(fieldOptions.fieldId, field.id));
      const added = field.options.filter((o) => addedIds.has(o.id));
      await tx.insert(fieldOptions).values(added.map((o, i) => ({ id: o.id, fieldId: field.id, label: o.label, position: first + i })));
    }
  }

  private async writeNewFolders(tx: Tx, plans: readonly FolderPlan[]): Promise<void> {
    const created = plans.filter((f) => f.isNew && f.touched);
    if (created.length) await tx.insert(folders).values(created.map(({ id, ensembleId, name }) => ({ id, ensembleId, name })));
  }

  private async writeScores(tx: Tx, states: readonly ScoreState[]): Promise<void> {
    const created = states.filter((s) => s.isNew);
    for (let i = 0; i < created.length; i += INSERT_CHUNK) {
      await tx.insert(scores).values(created.slice(i, i + INSERT_CHUNK).map((s) => ({ id: s.id, ...s.fixed })));
    }
    for (const state of created) await this.scoreRows.writeCustomValues(tx, state.id, state.custom);
    for (const state of states) {
      if (state.isNew || !state.changed) continue;
      await tx.update(scores).set({ ...state.fixed, updatedAt: new Date() }).where(eq(scores.id, state.id));
      await this.scoreRows.writeCustomValues(tx, state.id, state.custom);
    }
  }

  private async writeFolderEntries(tx: Tx, plans: readonly FolderPlan[]): Promise<void> {
    for (const folder of plans) {
      if (!folder.added.length) continue;
      for (let i = 0; i < folder.added.length; i += INSERT_CHUNK) {
        await tx.insert(folderEntries).values(
          folder.added.slice(i, i + INSERT_CHUNK).map((e) => ({ ...e, folderId: folder.id, numberSortKey: folderNumberSortKey(e.number, e.numberSuffix) })),
        );
      }
      await tx.update(folders).set({ updatedAt: new Date() }).where(eq(folders.id, folder.id));
    }
  }
}

async function lockImports(tx: Tx): Promise<void> {
  try {
    await tx.select({ id: scoreImportLock.id }).from(scoreImportLock).where(eq(scoreImportLock.id, 1)).for('update');
  } catch (error) {
    if (isLockTimeout(error)) throw ProblemException.conflict('import-busy', 'Another score import is still running');
    throw error;
  }
}
