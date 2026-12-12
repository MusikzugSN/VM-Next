import { sql } from 'drizzle-orm';
import { boolean, check, date, index, int, json, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users';
import { members } from './members';

export const memberRelations = mysqlTable(
  'member_relations',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    guardianMemberId: varchar('guardian_member_id', { length: 36 }).references(() => members.id, { onDelete: 'restrict' }),
    firstName: varchar('first_name', { length: 100 }),
    lastName: varchar('last_name', { length: 100 }),
    phone: varchar('phone', { length: 64 }),
    email: varchar('email', { length: 255 }),
    street: varchar('street', { length: 255 }),
    postalCode: varchar('postal_code', { length: 16 }),
    city: varchar('city', { length: 100 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_relations_member_idx').on(t.memberId),
    index('member_relations_guardian_idx').on(t.guardianMemberId),
    check('member_relations_person_check', sql`${t.guardianMemberId} is not null or ${t.lastName} is not null`),
  ],
);

export const memberEmergencyContacts = mysqlTable(
  'member_emergency_contacts',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 200 }).notNull(),
    phone: varchar('phone', { length: 64 }).notNull(),
    relation: varchar('relation', { length: 100 }),
    position: int('position').notNull(),
  },
  (t) => [index('member_emergency_contacts_member_idx').on(t.memberId, t.position)],
);

export const memberStatusHistory = mysqlTable(
  'member_status_history',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    statusKey: varchar('status_key', { length: 40 }).notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    exitReasonKey: varchar('exit_reason_key', { length: 40 }),
    noticeDate: date('notice_date', { mode: 'string' }),
    deviationReason: varchar('deviation_reason', { length: 500 }),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_status_history_member_idx').on(t.memberId, t.validFrom),
    index('member_status_history_status_idx').on(t.statusKey, t.validFrom),
    check('member_status_history_range_check', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
  ],
);

export const memberSettings = mysqlTable('member_settings', {
  id: int('id').primaryKey(),
  memberNumberPrefix: varchar('member_number_prefix', { length: 16 }).notNull().default(''),
  memberNumberDigits: int('member_number_digits').notNull().default(4),
  nextMemberNumber: int('next_member_number').notNull().default(1),
  yearEndCheckFrom: varchar('year_end_check_from', { length: 5 }).notNull().default('10-01'),
  archiveYears: int('archive_years').notNull().default(10),
  auditMonths: int('audit_months').notNull().default(24),
  keepOffices: boolean('keep_offices').notNull().default(false),
  joinSettings: json('join_settings').$type<unknown>(),
  importRollbackDays: int('import_rollback_days').notNull().default(7),
  importMapping: json('import_mapping').$type<unknown>(),
  updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
});
