import { json, mysqlTable, timestamp, date, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users';

export const statuteVersions = mysqlTable('statute_versions', {
  id: varchar('id', { length: 36 }).primaryKey(),
  validFrom: date('valid_from', { mode: 'string' }).notNull().unique(),
  note: varchar('note', { length: 200 }),
  content: json('content').notNull(),
  createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
});
