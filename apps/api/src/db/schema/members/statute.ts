import { date, index, json, mysqlTable, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users';

export const rules = mysqlTable(
  'rules',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    kind: varchar('kind', { length: 40 }).notNull(),
    ruleKey: varchar('rule_key', { length: 40 }).notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    data: json('data').notNull(),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('rules_kind_key_from').on(t.kind, t.ruleKey, t.validFrom), index('rules_kind').on(t.kind)],
);
