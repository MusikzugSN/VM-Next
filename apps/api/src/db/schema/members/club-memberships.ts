import { sql } from 'drizzle-orm';
import { check, date, index, mysqlTable, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { users } from '../users';
import { members } from './members';
import { memberRelations } from './relations';

export const clubMemberships = mysqlTable('club_memberships', {
  id: varchar('id', { length: 36 }).primaryKey(),
  payerMemberId: varchar('payer_member_id', { length: 36 }).references(() => members.id, { onDelete: 'set null' }),
  payerRelationId: varchar('payer_relation_id', { length: 36 }).references(() => memberRelations.id, { onDelete: 'set null' }),
  limitOverrideReason: varchar('limit_override_reason', { length: 500 }),
  limitOverrideAt: timestamp('limit_override_at', { fsp: 6 }),
  limitOverrideBy: varchar('limit_override_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
});

export const clubMembershipModels = mysqlTable(
  'club_membership_models',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    membershipId: varchar('membership_id', { length: 36 })
      .notNull()
      .references(() => clubMemberships.id, { onDelete: 'cascade' }),
    modelKey: varchar('model_key', { length: 40 }).notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('club_membership_models_start_idx').on(t.membershipId, t.validFrom),
    index('club_membership_models_key_idx').on(t.modelKey, t.validTo),
    check('club_membership_models_range_check', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
  ],
);

export const clubMembershipMembers = mysqlTable(
  'club_membership_members',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    membershipId: varchar('membership_id', { length: 36 })
      .notNull()
      .references(() => clubMemberships.id, { onDelete: 'cascade' }),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('club_membership_members_membership_idx').on(t.membershipId, t.validTo),
    index('club_membership_members_member_idx').on(t.memberId, t.validFrom),
    uniqueIndex('club_membership_members_open_idx').on(t.memberId, sql`((case when ${t.validTo} is null then 1 end))`),
    check('club_membership_members_range_check', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
  ],
);
