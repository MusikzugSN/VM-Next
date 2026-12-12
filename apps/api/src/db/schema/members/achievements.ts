import { sql } from 'drizzle-orm';
import { boolean, check, date, index, int, json, mysqlTable, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import type { HonorRulesContent } from '@vm-web/shared';
import { users } from '../users';
import { members } from './members';

export const qualificationTypes = mysqlTable(
  'qualification_types',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    category: varchar('category', { length: 100 }).notNull(),
    expires: boolean('expires').notNull(),
    validityMonths: int('validity_months'),
    reminderMonths: int('reminder_months'),
    archivedAt: timestamp('archived_at', { fsp: 6 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('qualification_types_name_idx').on(sql`(lower(${t.name}))`),
    check('qualification_types_validity_check', sql`${t.expires} = false or ${t.validityMonths} is not null`),
  ],
);

export const memberQualifications = mysqlTable(
  'member_qualifications',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    typeId: varchar('type_id', { length: 36 })
      .notNull()
      .references(() => qualificationTypes.id, { onDelete: 'restrict' }),
    acquiredOn: date('acquired_on', { mode: 'string' }).notNull(),
    validUntil: date('valid_until', { mode: 'string' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_qualifications_member_idx').on(t.memberId, t.typeId),
    index('member_qualifications_valid_idx').on(t.validUntil),
    check('member_qualifications_range_check', sql`${t.validUntil} is null or ${t.validUntil} >= ${t.acquiredOn}`),
  ],
);

export const criminalRecordNotes = mysqlTable(
  'criminal_record_notes',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    inspectedOn: date('inspected_on', { mode: 'string' }).notNull(),
    inspectedBy: varchar('inspected_by', { length: 200 }).notNull(),
    issuedOn: date('issued_on', { mode: 'string' }).notNull(),
    resubmitOn: date('resubmit_on', { mode: 'string' }).notNull(),
    recordedBy: varchar('recorded_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    recordedByName: varchar('recorded_by_name', { length: 255 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [index('criminal_record_notes_member_idx').on(t.memberId, t.inspectedOn), index('criminal_record_notes_resubmit_idx').on(t.resubmitOn)],
);

export const memberOffices = mysqlTable(
  'member_offices',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_offices_member_idx').on(t.memberId, t.validFrom),
    index('member_offices_name_idx').on(t.name),
    check('member_offices_range_check', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
  ],
);

export const honorRuleVersions = mysqlTable('honor_rule_versions', {
  id: varchar('id', { length: 36 }).primaryKey(),
  validFrom: date('valid_from', { mode: 'string' }).notNull().unique(),
  note: varchar('note', { length: 200 }),
  content: json('content').$type<HonorRulesContent>().notNull(),
  createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
});

export const honorProposals = mysqlTable(
  'honor_proposals',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    ruleKey: varchar('rule_key', { length: 40 }).notNull(),
    year: int('year').notNull(),
    decision: varchar('decision', { length: 16 }).notNull(),
    reason: varchar('reason', { length: 500 }),
    decidedBy: varchar('decided_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    decidedByName: varchar('decided_by_name', { length: 255 }).notNull(),
    decidedAt: timestamp('decided_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('honor_proposals_member_rule_year_idx').on(t.memberId, t.ruleKey, t.year),
    index('honor_proposals_year_idx').on(t.year),
    check('honor_proposals_decision_check', sql`${t.decision} in ('approve', 'later', 'agm')`),
  ],
);

export const memberHonors = mysqlTable(
  'member_honors',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    ruleKey: varchar('rule_key', { length: 40 }),
    name: varchar('name', { length: 200 }).notNull(),
    awardedBy: varchar('awarded_by', { length: 16 }).notNull(),
    awardedOn: date('awarded_on', { mode: 'string' }).notNull(),
    occasion: varchar('occasion', { length: 200 }),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_honors_member_idx').on(t.memberId, t.awardedOn),
    index('member_honors_awarded_idx').on(t.awardedOn),
    uniqueIndex('member_honors_member_rule_idx').on(t.memberId, t.ruleKey),
    check('member_honors_awarded_by_check', sql`${t.awardedBy} in ('federation', 'club')`),
  ],
);
