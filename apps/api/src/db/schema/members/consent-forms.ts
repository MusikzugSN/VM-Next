import { sql } from 'drizzle-orm';
import { char, check, date, index, int, json, mysqlTable, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { ensembles } from '../ensembles';
import { users } from '../users';
import { importRuns } from './imports';
import { members } from './members';

export const formBatches = mysqlTable(
  'form_batches',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    kind: varchar('kind', { length: 16 }).notNull(),
    ensembleId: varchar('ensemble_id', { length: 36 }).references(() => ensembles.id, { onDelete: 'set null' }),
    ensembleName: varchar('ensemble_name', { length: 200 }),
    importRunId: varchar('import_run_id', { length: 36 }).references(() => importRuns.id, { onDelete: 'set null' }),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    createdByName: varchar('created_by_name', { length: 255 }),
    count: int('count').notNull(),
    pdfKey: varchar('pdf_key', { length: 255 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [index('form_batches_created_idx').on(t.createdAt), index('form_batches_import_run_idx').on(t.importRunId), check('form_batches_kind_check', sql`${t.kind} in ('open-consents', 'ensemble', 'members', 'reissue', 'import')`)],
);

export const consentForms = mysqlTable(
  'consent_forms',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    codeHash: char('code_hash', { length: 64 }).notNull(),
    batchId: varchar('batch_id', { length: 36 }).references(() => formBatches.id, { onDelete: 'set null' }),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    textVersions: json('text_versions').$type<Record<string, string>>().notNull(),
    issuedOn: date('issued_on', { mode: 'string' }).notNull(),
    validUntil: date('valid_until', { mode: 'string' }).notNull(),
    usedAt: timestamp('used_at', { fsp: 6 }),
    usedVia: varchar('used_via', { length: 16 }),
    invalidatedAt: timestamp('invalidated_at', { fsp: 6 }),
    failedAttempts: int('failed_attempts').notNull().default(0),
    tokenHash: char('token_hash', { length: 64 }),
    tokenUntil: timestamp('token_until', { fsp: 6 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('consent_forms_code_hash_unique').on(t.codeHash),
    index('consent_forms_member_idx').on(t.memberId, t.createdAt),
    index('consent_forms_batch_idx').on(t.batchId),
    index('consent_forms_used_idx').on(t.usedAt),
    check('consent_forms_used_via_check', sql`${t.usedVia} is null or ${t.usedVia} in ('paper', 'online')`),
  ],
);
