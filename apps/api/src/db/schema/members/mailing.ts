import { sql } from 'drizzle-orm';
import { boolean, char, check, index, int, json, mysqlTable, text, timestamp, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import type { MailValues, RecipientFilter } from '@vm-web/shared';
import { users } from '../users';

export const recipientLists = mysqlTable(
  'recipient_lists',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    filter: json('filter').$type<RecipientFilter>().notNull(),
    updatedBy: varchar('updated_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    updatedByName: varchar('updated_by_name', { length: 255 }),
    updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('recipient_lists_name_idx').on(t.name)],
);

export const mailTemplates = mysqlTable(
  'mail_templates',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    subject: varchar('subject', { length: 200 }).notNull(),
    body: text('body').notNull(),
    necessary: boolean('necessary').notNull().default(false),
    updatedBy: varchar('updated_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('mail_templates_name_idx').on(t.name)],
);

export const mailSends = mysqlTable(
  'mail_sends',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    userName: varchar('user_name', { length: 255 }).notNull(),
    listName: varchar('list_name', { length: 100 }),
    subject: varchar('subject', { length: 200 }).notNull(),
    body: text('body').notNull(),
    necessary: boolean('necessary').notNull(),
    recipients: int('recipients').notNull(),
    createdAt: timestamp('created_at', { fsp: 6 }).notNull().defaultNow(),
  },
  (t) => [index('mail_sends_created_idx').on(t.createdAt)],
);

export const mailSendRecipients = mysqlTable(
  'mail_send_recipients',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    sendId: varchar('send_id', { length: 36 })
      .notNull()
      .references(() => mailSends.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }).notNull(),
    memberIds: json('member_ids').$type<string[]>().notNull(),
    vars: json('vars').$type<MailValues>().notNull(),
    tokenHash: char('token_hash', { length: 64 }),
    pendingToken: varchar('pending_token', { length: 64 }),
    state: varchar('state', { length: 16 }).notNull().default('pending'),
    attempts: int('attempts').notNull().default(0),
    claimedAt: timestamp('claimed_at', { fsp: 6 }),
    sentAt: timestamp('sent_at', { fsp: 6 }),
    unsubscribedAt: timestamp('unsubscribed_at', { fsp: 6 }),
  },
  (t) => [
    index('mail_send_recipients_send_idx').on(t.sendId, t.state),
    index('mail_send_recipients_state_idx').on(t.state),
    uniqueIndex('mail_send_recipients_token_idx').on(t.tokenHash),
    check('mail_send_recipients_state_check', sql`${t.state} in ('pending', 'sending', 'sent', 'failed')`),
  ],
);
