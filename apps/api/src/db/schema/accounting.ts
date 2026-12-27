import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, foreignKey, index, int, json, mysqlTable, primaryKey, text, timestamp, tinyint, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { ENTRY_KINDS, SPHERES } from '@vm-web/shared';
import { ensembles } from './ensembles';
import { users } from './users';

const id = (name: string) => varchar(name, { length: 36 });
const cents = (name: string) => bigint(name, { mode: 'number' });
const day = (name: string) => date(name, { mode: 'string' });
const instant = (name: string) => timestamp(name, { fsp: 6 });
const personId = (name: string) => id(name).references(() => users.id, { onDelete: 'set null' });
const personName = (name: string) => varchar(name, { length: 255 });

export const accountingSettings = mysqlTable(
  'accounting_settings',
  {
    id: tinyint('id').primaryKey().default(1),
    smallBusiness: boolean('small_business').notNull().default(true),
    businessLimitCents: cents('business_limit_cents').notNull().default(5_000_000),
    businessWarnCents: cents('business_warn_cents').notNull().default(4_500_000),
    mileageRateCents: int('mileage_rate_cents').notNull().default(30),
    claimIbanDays: int('claim_iban_days').notNull().default(90),
    claimMails: boolean('claim_mails').notNull().default(true),
    donationSettings: json('donation_settings'),
    chainLength: int('chain_length').notNull().default(0),
    chainHash: varchar('chain_hash', { length: 64 }).notNull().default(''),
  },
  (t) => [check('accounting_settings_single_row_check', sql`${t.id} = 1`)],
);

export const accountingAccounts = mysqlTable(
  'accounting_accounts',
  {
    id: id('id').primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    type: varchar('type', { length: 10, enum: ['bank', 'cash'] }).notNull(),
    iban: varchar('iban', { length: 34 }),
    numberPrefix: varchar('number_prefix', { length: 10 }).notNull(),
    ensembleId: id('ensemble_id').notNull().references(() => ensembles.id, { onDelete: 'restrict' }),
    openingCents: cents('opening_cents').notNull(),
    openingOn: day('opening_on').notNull(),
    warnNegative: boolean('warn_negative').notNull(),
    archivedAt: instant('archived_at'),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('accounting_accounts_name_idx').on(t.ensembleId, sql`(lower(${t.name}))`), uniqueIndex('accounting_accounts_prefix_idx').on(t.numberPrefix)],
);

export const accountingCategories = mysqlTable(
  'accounting_categories',
  {
    id: id('id').primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    direction: varchar('direction', { length: 10, enum: ['income', 'expense'] }).notNull(),
    sphere: varchar('sphere', { length: 10, enum: SPHERES }).notNull(),
    archived: boolean('archived').notNull().default(false),
  },
  (t) => [uniqueIndex('accounting_categories_name_idx').on(t.direction, sql`(lower(${t.name}))`)],
);

export const accountingAreas = mysqlTable(
  'accounting_areas',
  { id: id('id').primaryKey(), name: varchar('name', { length: 255 }).notNull(), archived: boolean('archived').notNull().default(false) },
  (t) => [uniqueIndex('accounting_areas_name_idx').on(sql`(lower(${t.name}))`)],
);

export const accountingProjects = mysqlTable(
  'accounting_projects',
  {
    id: id('id').primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    ensembleId: id('ensemble_id').references(() => ensembles.id, { onDelete: 'restrict' }),
    finished: boolean('finished').notNull().default(false),
  },
  (t) => [uniqueIndex('accounting_projects_name_idx').on(sql`(lower(${t.name}))`)],
);

export const accountingEntries = mysqlTable(
  'accounting_entries',
  {
    id: id('id').primaryKey(),
    kind: varchar('kind', { length: 10, enum: ENTRY_KINDS }).notNull(),
    status: varchar('status', { length: 10, enum: ['draft', 'posted'] }).notNull().default('draft'),
    number: varchar('number', { length: 40 }),
    numberSeq: int('number_seq'),
    accountId: id('account_id').notNull().references(() => accountingAccounts.id, { onDelete: 'restrict' }),
    counterAccountId: id('counter_account_id'),
    bookedOn: day('booked_on').notNull(),
    amountCents: cents('amount_cents').notNull(),
    text: varchar('text', { length: 200 }).notNull(),
    contact: varchar('contact', { length: 150 }),
    reversesId: id('reverses_id'),
    createdBy: personId('created_by'),
    createdByName: personName('created_by_name').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
    postedByName: personName('posted_by_name'),
    postedAt: instant('posted_at'),
    chainIndex: int('chain_index'),
    chainHash: varchar('chain_hash', { length: 64 }),
  },
  (t) => [
    foreignKey({ columns: [t.counterAccountId], foreignColumns: [accountingAccounts.id], name: 'accounting_entries_counter_fk' }).onDelete('restrict'),
    foreignKey({ columns: [t.reversesId], foreignColumns: [t.id], name: 'accounting_entries_reverses_fk' }).onDelete('restrict'),
    uniqueIndex('accounting_entries_number_idx').on(t.number),
    uniqueIndex('accounting_entries_reverses_idx').on(t.reversesId),
    uniqueIndex('accounting_entries_chain_idx').on(t.chainIndex),
    index('accounting_entries_account_date_idx').on(t.accountId, t.bookedOn),
    index('accounting_entries_date_idx').on(t.bookedOn, t.id),
    check('accounting_entries_posted_check', sql`(${t.status} = 'posted') = (${t.number} is not null and ${t.numberSeq} is not null and ${t.postedAt} is not null and ${t.chainIndex} is not null and ${t.chainHash} is not null)`),
    check('accounting_entries_reversal_check', sql`(${t.kind} = 'reversal') = (${t.reversesId} is not null)`),
  ],
);

export const accountingSplits = mysqlTable(
  'accounting_splits',
  {
    id: id('id').primaryKey(),
    entryId: id('entry_id').notNull().references(() => accountingEntries.id, { onDelete: 'cascade' }),
    position: int('position').notNull(),
    amountCents: cents('amount_cents').notNull(),
    categoryId: id('category_id').references(() => accountingCategories.id, { onDelete: 'restrict' }),
    sphere: varchar('sphere', { length: 10, enum: SPHERES }),
    vatRate: tinyint('vat_rate').notNull().default(0),
    areaId: id('area_id').references(() => accountingAreas.id, { onDelete: 'restrict' }),
    projectId: id('project_id').references(() => accountingProjects.id, { onDelete: 'restrict' }),
  },
  (t) => [uniqueIndex('accounting_splits_position_idx').on(t.entryId, t.position)],
);

export const accountingReceipts = mysqlTable(
  'accounting_receipts',
  {
    id: id('id').primaryKey(),
    kind: varchar('kind', { length: 10, enum: ['upload', 'own'] }).notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    fileKey: varchar('file_key', { length: 255 }).notNull(),
    mime: varchar('mime', { length: 60 }).notNull(),
    sizeBytes: int('size_bytes').notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    format: varchar('format', { length: 15, enum: ['zugferd', 'xrechnung'] }),
    ensembleId: id('ensemble_id').notNull().references(() => ensembles.id, { onDelete: 'restrict' }),
    uploadedBy: personId('uploaded_by'),
    uploadedByName: personName('uploaded_by_name').notNull(),
    issuer: varchar('issuer', { length: 150 }),
    issuedOn: day('issued_on'),
    amountCents: cents('amount_cents'),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [index('accounting_receipts_created_idx').on(t.createdAt, t.id)],
);

export const accountingEntryReceipts = mysqlTable(
  'accounting_entry_receipts',
  {
    entryId: id('entry_id').notNull(),
    receiptId: id('receipt_id').notNull(),
    sealed: boolean('sealed').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.receiptId] }),
    foreignKey({ columns: [t.entryId], foreignColumns: [accountingEntries.id], name: 'accounting_entry_receipts_entry_fk' }).onDelete('restrict'),
    foreignKey({ columns: [t.receiptId], foreignColumns: [accountingReceipts.id], name: 'accounting_entry_receipts_receipt_fk' }).onDelete('restrict'),
  ],
);

export const accountingLog = mysqlTable(
  'accounting_log',
  {
    id: id('id').primaryKey(),
    entryId: id('entry_id').notNull().references(() => accountingEntries.id, { onDelete: 'cascade' }),
    action: varchar('action', { length: 20 }).notNull(),
    userId: personId('user_id'),
    userName: personName('user_name').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [index('accounting_log_entry_idx').on(t.entryId, t.id)],
);

export const accountingMonthClosings = mysqlTable(
  'accounting_month_closings',
  { year: int('year').notNull(), month: tinyint('month').notNull(), closedByName: personName('closed_by_name').notNull(), closedAt: instant('closed_at').notNull() },
  (t) => [primaryKey({ columns: [t.year, t.month] })],
);

export const accountingYearClosings = mysqlTable('accounting_year_closings', {
  year: int('year').primaryKey(),
  closedByName: personName('closed_by_name').notNull(),
  closedAt: instant('closed_at').notNull(),
});

export const accountingAudits = mysqlTable('accounting_audits', {
  year: int('year').primaryKey(),
  finishedByName: personName('finished_by_name').notNull(),
  finishedAt: instant('finished_at').notNull(),
});

export const accountingAuditBalances = mysqlTable(
  'accounting_audit_balances',
  {
    year: int('year').notNull(),
    accountId: id('account_id').notNull(),
    countedCents: cents('counted_cents'),
    receiptId: id('receipt_id'),
    checkedByName: personName('checked_by_name').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.year, t.accountId] }),
    foreignKey({ columns: [t.accountId], foreignColumns: [accountingAccounts.id], name: 'accounting_audit_balances_account_fk' }).onDelete('restrict'),
    foreignKey({ columns: [t.receiptId], foreignColumns: [accountingReceipts.id], name: 'accounting_audit_balances_receipt_fk' }).onDelete('restrict'),
  ],
);

export const accountingQuestions = mysqlTable(
  'accounting_questions',
  {
    id: id('id').primaryKey(),
    year: int('year').notNull(),
    entryId: id('entry_id').notNull().references(() => accountingEntries.id, { onDelete: 'restrict' }),
    resolvedAt: instant('resolved_at'),
  },
  (t) => [index('accounting_questions_year_idx').on(t.year)],
);

export const accountingQuestionMessages = mysqlTable(
  'accounting_question_messages',
  {
    id: id('id').primaryKey(),
    questionId: id('question_id').notNull(),
    userId: personId('user_id'),
    userName: personName('user_name').notNull(),
    text: text('text').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [foreignKey({ columns: [t.questionId], foreignColumns: [accountingQuestions.id], name: 'accounting_question_messages_question_fk' }).onDelete('cascade')],
);

export const accountingClaims = mysqlTable(
  'accounting_claims',
  {
    id: id('id').primaryKey(),
    title: varchar('title', { length: 200 }).notNull(),
    ensembleId: id('ensemble_id').notNull().references(() => ensembles.id, { onDelete: 'restrict' }),
    projectId: id('project_id').references(() => accountingProjects.id, { onDelete: 'restrict' }),
    amountCents: cents('amount_cents').notNull(),
    iban: varchar('iban', { length: 34 }),
    waived: boolean('waived').notNull(),
    status: varchar('status', { length: 10, enum: ['submitted', 'approved', 'rejected'] }).notNull().default('submitted'),
    submittedBy: personId('submitted_by'),
    submittedByName: personName('submitted_by_name').notNull(),
    submittedAt: instant('submitted_at').notNull().defaultNow(),
    decidedByName: personName('decided_by_name'),
    decidedAt: instant('decided_at'),
    rejectReason: varchar('reject_reason', { length: 500 }),
    entryId: id('entry_id'),
    statementReceiptId: id('statement_receipt_id'),
  },
  (t) => [
    foreignKey({ columns: [t.entryId], foreignColumns: [accountingEntries.id], name: 'accounting_claims_entry_fk' }).onDelete('restrict'),
    foreignKey({ columns: [t.statementReceiptId], foreignColumns: [accountingReceipts.id], name: 'accounting_claims_statement_fk' }).onDelete('restrict'),
    uniqueIndex('accounting_claims_entry_idx').on(t.entryId),
    uniqueIndex('accounting_claims_statement_idx').on(t.statementReceiptId),
    index('accounting_claims_status_idx').on(t.status, t.ensembleId),
    check('accounting_claims_approved_check', sql`(${t.status} = 'approved') = (${t.entryId} is not null and ${t.statementReceiptId} is not null)`),
    check('accounting_claims_rejected_check', sql`(${t.status} = 'rejected') = (${t.rejectReason} is not null)`),
  ],
);

export const accountingClaimItems = mysqlTable(
  'accounting_claim_items',
  {
    id: id('id').primaryKey(),
    claimId: id('claim_id').notNull().references(() => accountingClaims.id, { onDelete: 'cascade' }),
    position: int('position').notNull(),
    text: varchar('text', { length: 150 }).notNull(),
    spentOn: day('spent_on').notNull(),
    amountCents: cents('amount_cents').notNull(),
    km: int('km'),
    rateCents: int('rate_cents'),
    receiptId: id('receipt_id'),
    missingReason: varchar('missing_reason', { length: 500 }),
  },
  (t) => [
    foreignKey({ columns: [t.receiptId], foreignColumns: [accountingReceipts.id], name: 'accounting_claim_items_receipt_fk' }).onDelete('restrict'),
    uniqueIndex('accounting_claim_items_position_idx').on(t.claimId, t.position),
    uniqueIndex('accounting_claim_items_receipt_idx').on(t.receiptId),
    check('accounting_claim_items_proof_check', sql`(${t.receiptId} is not null) + (${t.km} is not null and ${t.rateCents} is not null) + (${t.missingReason} is not null) = 1`),
  ],
);

export const accountingDonationCertificates = mysqlTable(
  'accounting_donation_certificates',
  {
    id: id('id').primaryKey(),
    claimId: id('claim_id').notNull(),
    entryId: id('entry_id').notNull(),
    receiptId: id('receipt_id').notNull(),
    issuedOn: day('issued_on').notNull(),
    voidedAt: instant('voided_at'),
  },
  (t) => [
    foreignKey({ columns: [t.claimId], foreignColumns: [accountingClaims.id], name: 'accounting_donation_certificates_claim_fk' }).onDelete('restrict'),
    foreignKey({ columns: [t.entryId], foreignColumns: [accountingEntries.id], name: 'accounting_donation_certificates_entry_fk' }).onDelete('restrict'),
    foreignKey({ columns: [t.receiptId], foreignColumns: [accountingReceipts.id], name: 'accounting_donation_certificates_receipt_fk' }).onDelete('restrict'),
    uniqueIndex('accounting_donation_certificates_receipt_idx').on(t.receiptId),
    uniqueIndex('accounting_donation_certificates_valid_idx').on(sql`(case when ${t.voidedAt} is null then ${t.entryId} end)`),
  ],
);
