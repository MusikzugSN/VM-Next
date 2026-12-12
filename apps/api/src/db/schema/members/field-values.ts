import { index, json, mysqlTable, primaryKey, varchar } from 'drizzle-orm/mysql-core';
import { fieldDefinitions } from '../fields';
import { members } from './members';

export const memberFieldValues = mysqlTable(
  'member_field_values',
  {
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    fieldId: varchar('field_id', { length: 36 })
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: 'cascade' }),
    value: json('value').notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.fieldId] }), index('member_field_values_field_idx').on(t.fieldId)],
);
