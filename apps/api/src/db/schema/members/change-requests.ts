import { sql } from 'drizzle-orm';
import { check, date, index, json, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import type { ChangeValues } from '@vm-web/shared';
import { users } from '../users';
import { members } from './members';

export const changeRequests = mysqlTable(
  'change_requests',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    memberId: varchar('member_id', { length: 36 })
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    changes: json('changes').$type<ChangeValues>().notNull(),
    previous: json('previous').$type<ChangeValues>().notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    message: varchar('message', { length: 1000 }),
    state: varchar('state', { length: 16 }).notNull().default('open'),
    reason: varchar('reason', { length: 500 }),
    createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    decidedBy: varchar('decided_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    decidedByName: varchar('decided_by_name', { length: 255 }),
    decidedAt: timestamp('decided_at', { fsp: 6 }),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [
    index('change_requests_member_idx').on(t.memberId, t.createdAt),
    index('change_requests_state_idx').on(t.state, t.validFrom),
    check('change_requests_state_check', sql`${t.state} in ('open', 'scheduled', 'applied', 'rejected', 'withdrawn')`),
  ],
);
