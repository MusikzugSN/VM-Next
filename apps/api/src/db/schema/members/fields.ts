import { sql } from 'drizzle-orm';
import { boolean, index, int, json, mysqlEnum, mysqlTable, primaryKey, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { members } from './members';

const MEMBER_FIELD_TYPES = ['text', 'number', 'date', 'select', 'multiselect', 'link', 'boolean'] as const;

export const memberFieldDefinitions = mysqlTable(
  'member_field_definitions',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    type: mysqlEnum('type', MEMBER_FIELD_TYPES).notNull(),
    required: boolean('required').notNull().default(false),
    purpose: varchar('purpose', { length: 500 }).notNull(),
    position: int('position').notNull(),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('member_field_definitions_name_idx').on(sql`(lower(${t.name}))`)],
);

export const memberFieldOptions = mysqlTable(
  'member_field_options',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    fieldId: varchar('field_id', { length: 36 })
      .notNull()
      .references(() => memberFieldDefinitions.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 100 }).notNull(),
    position: int('position').notNull(),
  },
  (t) => [uniqueIndex('member_field_options_label_idx').on(t.fieldId, sql`(lower(${t.label}))`)],
);

export const memberFieldValues = mysqlTable(
  'member_field_values',
  {
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    fieldId: varchar('field_id', { length: 36 })
      .notNull()
      .references(() => memberFieldDefinitions.id, { onDelete: 'cascade' }),
    value: json('value').notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.fieldId] }), index('member_field_values_field_idx').on(t.fieldId)],
);
