import { sql, type SQL } from 'drizzle-orm';
import { boolean, timestamp, index, int, json, mysqlEnum, mysqlTable, primaryKey, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { scores } from './scores';

const FIELD_TYPES = ['text', 'number', 'date', 'select', 'multiselect', 'link', 'boolean'] as const;

export const FIELD_ENTITY = { score: 0, member: 1 } as const;
export type FieldEntity = (typeof FIELD_ENTITY)[keyof typeof FIELD_ENTITY];

export const fieldDefinitions = mysqlTable(
  'field_definitions',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    entity: int('entity').notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    nameKey: varchar('name_key', { length: 255 }).generatedAlwaysAs((): SQL => sql`lower(${fieldDefinitions.name})`, { mode: 'virtual' }),
    type: mysqlEnum('type', FIELD_TYPES).notNull(),
    required: boolean('required').notNull().default(false),
    purpose: varchar('purpose', { length: 500 }),
    position: int('position').notNull(),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('field_definitions_entity_name_idx').on(t.entity, t.nameKey)],
);

export const fieldOptions = mysqlTable(
  'field_options',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    fieldId: varchar('field_id', { length: 36 })
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 255 }).notNull(),
    position: int('position').notNull(),
  },
  (t) => [uniqueIndex('field_options_label_idx').on(t.fieldId, sql`lower(${t.label})`)],
);

export const scoreFieldValues = mysqlTable(
  'score_field_values',
  {
    scoreId: varchar('score_id', { length: 36 })
      .notNull()
      .references(() => scores.id, { onDelete: 'cascade' }),
    fieldId: varchar('field_id', { length: 36 })
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: 'cascade' }),
    value: json('value').notNull(),
  },
  (t) => [primaryKey({ columns: [t.scoreId, t.fieldId] }), index('score_field_values_field_idx').on(t.fieldId)],
);
