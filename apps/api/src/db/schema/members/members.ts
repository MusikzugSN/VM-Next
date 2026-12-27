import { sql } from 'drizzle-orm';
import { check, date, index, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { ensembles } from '../ensembles';
import { users } from '../users';

export const MEMBER_GENDERS = ['female', 'male', 'diverse'] as const;

export const members = mysqlTable(
  'members',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberNumber: varchar('member_number', { length: 32 }).notNull().unique(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    birthDate: date('birth_date', { mode: 'string' }),
    gender: varchar('gender', { length: 16 }),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 64 }),
    mobile: varchar('mobile', { length: 64 }),
    street: varchar('street', { length: 255 }),
    postalCode: varchar('postal_code', { length: 16 }),
    city: varchar('city', { length: 100 }),
    iban: varchar('iban', { length: 34 }),
    entryDate: date('entry_date', { mode: 'string' }),
    trainingProofOn: date('training_proof_on', { mode: 'string' }),
    trainingProofUntil: date('training_proof_until', { mode: 'string' }),
    origin: varchar('origin', { length: 64 }).notNull().default('manual'),
    accountUserId: varchar('account_user_id', { length: 36 })
      .unique()
      .references(() => users.id, { onDelete: 'set null' }),
    idpSubject: varchar('idp_subject', { length: 255 }).unique(),
    idpUsername: varchar('idp_username', { length: 100 }),
    idpInvitedAt: timestamp('idp_invited_at', { fsp: 6 }),
    accountLinkedAt: timestamp('account_linked_at', { fsp: 6 }),
    archivedAt: timestamp('archived_at', { fsp: 6 }),
    reducedAt: timestamp('reduced_at', { fsp: 6 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('members_name_idx').on(sql`(lower(${t.lastName}))`, sql`(lower(${t.firstName}))`),
    check('members_gender_check', sql`${t.gender} is null or ${t.gender} in ('female', 'male', 'diverse')`),
    check('members_origin_check', sql`${t.origin} in ('manual', 'application') or ${t.origin} like 'import:%'`),
  ],
);

export const memberEnsembles = mysqlTable(
  'member_ensembles',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    ensembleId: varchar('ensemble_id', { length: 36 })
      .notNull()
      .references(() => ensembles.id, { onDelete: 'restrict' }),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('member_ensembles_member_idx').on(t.memberId, t.validTo),
    index('member_ensembles_ensemble_idx').on(t.ensembleId, t.validTo),
    check('member_ensembles_range_check', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
  ],
);
