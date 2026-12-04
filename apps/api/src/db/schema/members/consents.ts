import { sql } from 'drizzle-orm';
import { check, date, index, int, json, mysqlTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import type { ConsentEffect } from '@vm-web/shared';
import { users } from '../users';
import { consentForms } from './consent-forms';
import { members } from './members';

export const consentTypes = mysqlTable(
  'consent_types',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    effects: json('effects').$type<ConsentEffect[]>().notNull(),
    position: int('position').notNull(),
    archivedAt: timestamp('archived_at', { fsp: 6 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('consent_types_name_idx').on(sql`(lower(${t.name}))`)],
);

export const consentTextVersions = mysqlTable(
  'consent_text_versions',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    consentTypeId: varchar('consent_type_id', { length: 36 })
      .notNull()
      .references(() => consentTypes.id, { onDelete: 'restrict' }),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('consent_text_versions_type_date_idx').on(t.consentTypeId, t.validFrom)],
);

export const memberConsents = mysqlTable(
  'member_consents',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    consentTypeId: varchar('consent_type_id', { length: 36 })
      .notNull()
      .references(() => consentTypes.id, { onDelete: 'restrict' }),
    textVersionId: varchar('text_version_id', { length: 36 })
      .notNull()
      .references(() => consentTextVersions.id, { onDelete: 'restrict' }),
    decision: varchar('decision', { length: 16 }).notNull(),
    form: varchar('form', { length: 16 }).notNull(),
    decidedOn: date('decided_on', { mode: 'string' }).notNull(),
    grantedByName: varchar('granted_by_name', { length: 200 }),
    recordedBy: varchar('recorded_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    formId: varchar('form_id', { length: 36 }).references(() => consentForms.id, { onDelete: 'set null' }),
    recordedAt: timestamp('recorded_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_consents_member_type_idx').on(t.memberId, t.consentTypeId, t.recordedAt),
    index('member_consents_form_idx').on(t.formId),
    check('member_consents_decision_check', sql`${t.decision} in ('granted', 'revoked')`),
    check('member_consents_form_check', sql`${t.form} in ('online', 'paper', 'form-code', 'import')`),
  ],
);
