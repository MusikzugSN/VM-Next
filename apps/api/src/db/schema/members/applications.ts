import { sql } from 'drizzle-orm';
import { char, check, date, index, json, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import type { JoinSubmitBody } from '@vm-web/shared';
import { users } from '../users';
import { members } from './members';

export type ApplicationData = Omit<JoinSubmitBody, 'website' | 'statuteAccepted'>;

export const applications = mysqlTable(
  'applications',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    state: varchar('state', { length: 16 }).notNull().default('unconfirmed'),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    data: json('data').$type<ApplicationData>().notNull(),
    consentVersions: json('consent_versions').$type<Record<string, string>>().notNull(),
    statuteValidFrom: date('statute_valid_from', { mode: 'string' }),
    tokenHash: char('token_hash', { length: 64 }),
    confirmedAt: timestamp('confirmed_at', { fsp: 6 }),
    decidedAt: timestamp('decided_at', { fsp: 6 }),
    decidedBy: varchar('decided_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    decidedByName: varchar('decided_by_name', { length: 255 }),
    reason: varchar('reason', { length: 500 }),
    memberId: varchar('member_id', { length: 36 }).references(() => members.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('applications_state_idx').on(t.state, t.createdAt),
    index('applications_token_idx').on(t.tokenHash),
    check('applications_state_check', sql`${t.state} in ('unconfirmed', 'confirmed', 'accepting', 'accepted', 'rejected')`),
  ],
);
