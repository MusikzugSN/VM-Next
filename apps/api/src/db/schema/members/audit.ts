import { sql } from 'drizzle-orm';
import { check, index, mysqlTable, text, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users';

export const AUDIT_KINDS = ['read', 'change', 'export', 'mail'] as const;

export const auditEntries = mysqlTable(
  'audit_entries',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    kind: varchar('kind', { length: 16 }).notNull(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    userName: varchar('user_name', { length: 255 }).notNull(),
    memberId: varchar('member_id', { length: 36 }),
    block: varchar('block', { length: 64 }).notNull(),
    field: varchar('field', { length: 128 }),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    at: timestamp('at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_entries_member_idx').on(t.memberId, t.at),
    index('audit_entries_at_idx').on(t.at),
    index('audit_entries_reader_idx').on(t.userId, t.memberId, t.kind, t.at),
    check('audit_entries_kind_check', sql`${t.kind} in ('read', 'change', 'export', 'mail')`),
  ],
);
