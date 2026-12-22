import type { ImportDefaults } from '@vm-web/shared';
import { sql } from 'drizzle-orm';
import { check, index, int, json, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users';
import { members } from './members';

export interface ImportMappingData {
  columns: Record<number, string | null>;
  valueMapping: Record<string, Record<string, string | null>>;
}

export const importRuns = mysqlTable(
  'import_runs',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    mode: varchar('mode', { length: 16 }).notNull(),
    state: varchar('state', { length: 16 }).notNull().default('uploaded'),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    columns: json('columns').$type<string[]>().notNull(),
    mapping: json('mapping').$type<ImportMappingData>(),
    families: json('families').$type<Record<string, boolean>>(),
    guardians: json('guardians').$type<Record<string, string[]>>(),
    defaults: json('defaults').$type<ImportDefaults>(),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    createdByName: varchar('created_by_name', { length: 255 }),
    committedAt: timestamp('committed_at', { fsp: 6 }),
    rollbackUntil: timestamp('rollback_until', { fsp: 6 }),
    rolledBackAt: timestamp('rolled_back_at', { fsp: 6 }),
    created: int('created').notNull().default(0),
    updated: int('updated').notNull().default(0),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('import_runs_created_idx').on(t.createdAt),
    check('import_runs_mode_check', sql`${t.mode} in ('create', 'update')`),
    check('import_runs_state_check', sql`${t.state} in ('uploaded', 'validated', 'committing', 'committed', 'rolled-back')`),
  ],
);

export const importRows = mysqlTable(
  'import_rows',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    runId: varchar('run_id', { length: 36 })
      .notNull()
      .references(() => importRuns.id, { onDelete: 'cascade' }),
    rowNumber: int('row_number').notNull(),
    raw: json('raw').$type<string[]>().notNull(),
    edits: json('edits').$type<Record<string, string | null>>(),
    skipped: int('skipped').notNull().default(0),
    included: int('included').notNull().default(0),
    memberId: varchar('member_id', { length: 36 }).references(() => members.id, { onDelete: 'set null' }),
    previous: json('previous').$type<Record<string, string | null>>(),
  },
  (t) => [index('import_rows_run_idx').on(t.runId, t.rowNumber)],
);
