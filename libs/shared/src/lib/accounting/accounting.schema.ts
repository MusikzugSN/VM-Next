import * as z from 'zod';
import { idSchema, isoDateSchema, isoDateTimeSchema, queryBoolean, refSchema, shortNameSchema } from '../common/ids.schema';
import { cursorQuerySchema, pageSchema, SEARCH_MAX } from '../common/pagination.schema';
import { ENTRY_KINDS, SPHERES, VAT_RATES } from './accounting-math';
import { donationPartySchema, donationSettingsSchema } from './donations.schema';

export const AMOUNT_MAX_CENTS = 99_999_999_999;
export const MILEAGE_RATE_MAX_CENTS = 200;
export const ENTRY_TEXT_MAX = 200;
export const CONTACT_MAX = 150;
export const SPLITS_MAX = 50;
export const QUESTION_MAX = 2000;
export const RECEIPT_MAX_FILES = 20;
export const RECEIPT_FILE_FIELD = 'files';
export const RECEIPT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.xml';
export const RECEIPT_RETENTION_YEARS = 8;
export const CLAIM_IBAN_DAYS = { min: 1, max: 365 } as const;

const amountSchema = z.number().int().min(-AMOUNT_MAX_CENTS).max(AMOUNT_MAX_CENTS);
const yearSchema = z.coerce.number().int().min(2000).max(2100);
const monthSchema = z.number().int().min(1).max(12);
const prefixSchema = z.string().trim().max(10).regex(/^([A-ZÄÖÜ0-9]+-)?$/);

export const sphereSchema = z.enum(SPHERES);
export const entryKindSchema = z.enum(ENTRY_KINDS);
export const vatRateSchema = z.union(VAT_RATES.map((rate) => z.literal(rate)) as [z.ZodLiteral<0>, z.ZodLiteral<7>, z.ZodLiteral<19>]);
export const accountTypeSchema = z.enum(['bank', 'cash']);
export type AccountType = z.infer<typeof accountTypeSchema>;
export const entryStatusSchema = z.enum(['draft', 'posted']);
export const categoryDirectionSchema = z.enum(['income', 'expense']);
export type CategoryDirection = z.infer<typeof categoryDirectionSchema>;
export const receiptFormatSchema = z.enum(['zugferd', 'xrechnung']);
export type ReceiptFormat = z.infer<typeof receiptFormatSchema>;

export const accountingYearQuerySchema = z.object({ year: yearSchema });
export type AccountingYearQuery = z.infer<typeof accountingYearQuerySchema>;

export const accountSchema = z.object({
  id: idSchema,
  name: z.string(),
  type: accountTypeSchema,
  iban: z.string().nullable(),
  numberPrefix: z.string(),
  ensemble: refSchema,
  ofClub: z.boolean(),
  openingCents: z.number().int(),
  openingOn: isoDateSchema,
  warnNegative: z.boolean(),
  archived: z.boolean(),
  balanceCents: z.number().int(),
  negativeSince: isoDateSchema.nullable(),
  canBook: z.boolean(),
  hasEntries: z.boolean(),
});
export type Account = z.infer<typeof accountSchema>;
export const accountsResponseSchema = z.object({ items: z.array(accountSchema), ensembles: z.array(refSchema), closedThrough: isoDateSchema.nullable() });
export type AccountsResponse = z.infer<typeof accountsResponseSchema>;

export function isValidIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}

export const ibanSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, '').toUpperCase())
  .refine((value) => value === '' || isValidIban(value), 'invalid_format')
  .transform((value) => value || null);

export const saveAccountBodySchema = z.object({
  name: shortNameSchema,
  type: accountTypeSchema,
  iban: ibanSchema.nullable(),
  numberPrefix: prefixSchema,
  ensembleId: idSchema,
  openingCents: amountSchema,
  openingOn: isoDateSchema,
  warnNegative: z.boolean(),
});
export type SaveAccountBody = z.infer<typeof saveAccountBodySchema>;

export const accountHistoryResponseSchema = z.object({ items: z.array(z.object({ date: isoDateSchema, balanceCents: z.number().int() })) });
export type AccountHistoryResponse = z.infer<typeof accountHistoryResponseSchema>;

export const categorySchema = z.object({ id: idSchema, name: z.string(), direction: categoryDirectionSchema, sphere: sphereSchema, archived: z.boolean() });
export type Category = z.infer<typeof categorySchema>;
export const areaSchema = z.object({ id: idSchema, name: z.string(), archived: z.boolean() });
export type Area = z.infer<typeof areaSchema>;
export const projectSchema = z.object({ id: idSchema, name: z.string(), ensemble: refSchema.nullable(), finished: z.boolean() });
export type Project = z.infer<typeof projectSchema>;

export const saveCategoryBodySchema = z.object({ name: shortNameSchema, direction: categoryDirectionSchema, sphere: sphereSchema, archived: z.boolean().default(false) });
export type SaveCategoryBody = z.infer<typeof saveCategoryBodySchema>;
export const saveAreaBodySchema = z.object({ name: shortNameSchema, archived: z.boolean().default(false) });
export type SaveAreaBody = z.infer<typeof saveAreaBodySchema>;
export const saveProjectBodySchema = z.object({ name: shortNameSchema, ensembleId: idSchema.nullable(), finished: z.boolean().default(false) });
export type SaveProjectBody = z.infer<typeof saveProjectBodySchema>;

export const taxSettingsSchema = z.object({
  smallBusiness: z.boolean(),
  businessLimitCents: z.number().int().min(0).max(AMOUNT_MAX_CENTS),
  businessWarnCents: z.number().int().min(0).max(AMOUNT_MAX_CENTS),
  mileageRateCents: z.number().int().min(0).max(MILEAGE_RATE_MAX_CENTS),
  claimIbanDays: z.number().int().min(CLAIM_IBAN_DAYS.min).max(CLAIM_IBAN_DAYS.max),
  claimMails: z.boolean(),
});
export type TaxSettings = z.infer<typeof taxSettingsSchema>;

export const accountingSettingsResponseSchema = z.object({
  tax: taxSettingsSchema,
  categories: z.array(categorySchema),
  areas: z.array(areaSchema),
  projects: z.array(projectSchema),
  ensembles: z.array(refSchema),
  donations: donationSettingsSchema,
  legalIssuer: donationPartySchema.nullable(),
  today: isoDateSchema,
});
export type AccountingSettingsResponse = z.infer<typeof accountingSettingsResponseSchema>;

export const accountingOptionsResponseSchema = z.object({
  today: isoDateSchema,
  closedThrough: isoDateSchema.nullable(),
  smallBusiness: z.boolean(),
  accounts: z.array(z.object({ id: idSchema, name: z.string(), ensemble: refSchema, canBook: z.boolean(), openingOn: isoDateSchema, archived: z.boolean() })),
  categories: z.array(categorySchema),
  areas: z.array(areaSchema),
  projects: z.array(projectSchema),
  contacts: z.array(z.string()),
  receiptEnsembles: z.array(refSchema),
});
export type AccountingOptionsResponse = z.infer<typeof accountingOptionsResponseSchema>;

export const ENTRY_VIEWS = ['all', 'drafts', 'without-receipt'] as const;
export const entryViewSchema = z.enum(ENTRY_VIEWS);
export type EntryView = z.infer<typeof entryViewSchema>;
export const entrySortSchema = z.enum(['newest', 'oldest']);

export const entryFilterSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX).optional(),
  view: entryViewSchema.default('all'),
  accountId: idSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type EntryFilter = z.infer<typeof entryFilterSchema>;
export const entriesQuerySchema = cursorQuerySchema.extend({ ...entryFilterSchema.shape, sort: entrySortSchema.default('newest') });
export type EntriesQuery = z.infer<typeof entriesQuerySchema>;

export const entryRowSchema = z.object({
  id: idSchema,
  kind: entryKindSchema,
  status: entryStatusSchema,
  number: z.string().nullable(),
  bookedOn: isoDateSchema,
  text: z.string(),
  contact: z.string().nullable(),
  amountCents: z.number().int(),
  account: refSchema,
  counterAccount: refSchema.nullable(),
  reversesNumber: z.string().nullable(),
  receiptCount: z.number().int(),
  splits: z.array(z.object({ category: z.string().nullable(), sphere: sphereSchema.nullable(), area: z.string().nullable(), project: z.string().nullable() })),
});
export type EntryRow = z.infer<typeof entryRowSchema>;
export const entriesResponseSchema = pageSchema(entryRowSchema).extend({
  total: z.object({ count: z.number().int(), sumCents: z.number().int() }),
  counts: z.object({ drafts: z.number().int(), withoutReceipt: z.number().int() }),
});
export type EntriesResponse = z.infer<typeof entriesResponseSchema>;

export const receiptKindSchema = z.enum(['upload', 'own']);
export const receiptSchema = z.object({
  id: idSchema,
  kind: receiptKindSchema,
  fileName: z.string(),
  mime: z.string(),
  sizeBytes: z.number().int(),
  format: receiptFormatSchema.nullable(),
  ensemble: refSchema,
  uploadedBy: z.string(),
  uploadedAt: isoDateTimeSchema,
  issuer: z.string().nullable(),
  issuedOn: isoDateSchema.nullable(),
  amountCents: z.number().int().nullable(),
  entries: z.array(z.object({ id: idSchema, number: z.string().nullable(), bookedOn: isoDateSchema, text: z.string() })),
  claimId: idSchema.nullable(),
  canBook: z.boolean(),
  canDelete: z.boolean(),
});
export type Receipt = z.infer<typeof receiptSchema>;

export const RECEIPT_VIEWS = ['all', 'open', 'linked', 'e-invoice', 'own'] as const;
export const receiptViewSchema = z.enum(RECEIPT_VIEWS);
export type ReceiptView = z.infer<typeof receiptViewSchema>;
export const receiptsQuerySchema = cursorQuerySchema.extend({ view: receiptViewSchema.default('all'), q: z.string().trim().max(SEARCH_MAX).optional() });
export type ReceiptsQuery = z.infer<typeof receiptsQuerySchema>;
export const receiptsResponseSchema = pageSchema(receiptSchema).extend({ openCount: z.number().int() });
export type ReceiptsResponse = z.infer<typeof receiptsResponseSchema>;

export const uploadReceiptsQuerySchema = z.object({ ensembleId: idSchema });
export type UploadReceiptsQuery = z.infer<typeof uploadReceiptsQuerySchema>;
export const uploadReceiptsResponseSchema = z.object({ ids: z.array(idSchema) });
export type UploadReceiptsResponse = z.infer<typeof uploadReceiptsResponseSchema>;

export const OWN_RECEIPT_TEXT_MAX = 500;
export const ownReceiptBodySchema = z.object({
  ensembleId: idSchema,
  issuedOn: isoDateSchema,
  amountCents: amountSchema.refine((cents) => cents !== 0),
  recipient: z.string().trim().min(1).max(CONTACT_MAX),
  purpose: z.string().trim().min(1).max(OWN_RECEIPT_TEXT_MAX),
  reason: z.string().trim().min(1).max(OWN_RECEIPT_TEXT_MAX),
});
export type OwnReceiptBody = z.infer<typeof ownReceiptBodySchema>;

export const entrySplitSchema = z.object({
  amountCents: amountSchema,
  categoryId: idSchema.nullable(),
  sphere: sphereSchema.nullable(),
  vatRate: vatRateSchema,
  areaId: idSchema.nullable(),
  projectId: idSchema.nullable(),
});
export type EntrySplit = z.infer<typeof entrySplitSchema>;

export const createEntryBodySchema = z.object({
  kind: z.enum(['booking', 'transfer']),
  accountId: idSchema,
  counterAccountId: idSchema.nullable().default(null),
  bookedOn: isoDateSchema,
  amountCents: amountSchema,
  text: z.string().trim().min(1).max(ENTRY_TEXT_MAX),
});
export type CreateEntryBody = z.infer<typeof createEntryBodySchema>;

export const updateEntryBodySchema = z.object({
  accountId: idSchema,
  counterAccountId: idSchema.nullable(),
  bookedOn: isoDateSchema,
  amountCents: amountSchema,
  text: z.string().trim().max(ENTRY_TEXT_MAX),
  contact: z.string().trim().max(CONTACT_MAX).nullable(),
  splits: z.array(entrySplitSchema).max(SPLITS_MAX),
});
export type UpdateEntryBody = z.infer<typeof updateEntryBodySchema>;

export const reverseEntryBodySchema = z.object({ bookedOn: isoDateSchema, reason: z.string().trim().min(1).max(ENTRY_TEXT_MAX) });
export type ReverseEntryBody = z.infer<typeof reverseEntryBodySchema>;
export const linkReceiptBodySchema = z.object({ receiptId: idSchema });
export type LinkReceiptBody = z.infer<typeof linkReceiptBodySchema>;
export const createFromReceiptBodySchema = z.object({ accountId: idSchema });
export type CreateFromReceiptBody = z.infer<typeof createFromReceiptBodySchema>;

export const ACCOUNTING_LOG_ACTIONS = ['created', 'updated', 'posted', 'reversed', 'receipt-linked', 'receipt-unlinked'] as const;
export const entryDetailsResponseSchema = z.object({
  id: idSchema,
  kind: entryKindSchema,
  status: entryStatusSchema,
  number: z.string().nullable(),
  accountId: idSchema,
  counterAccountId: idSchema.nullable(),
  bookedOn: isoDateSchema,
  amountCents: z.number().int(),
  text: z.string(),
  contact: z.string().nullable(),
  splits: z.array(entrySplitSchema),
  receipts: z.array(receiptSchema.extend({ sealed: z.boolean() })),
  reverses: z.object({ id: idSchema, number: z.string() }).nullable(),
  reversedBy: z.object({ id: idSchema, number: z.string() }).nullable(),
  claim: z.object({ id: idSchema, submittedBy: z.string(), certified: z.boolean() }).nullable(),
  canEdit: z.boolean(),
  log: z.array(z.object({ action: z.enum(ACCOUNTING_LOG_ACTIONS), by: z.string(), at: isoDateTimeSchema })),
});
export type EntryDetailsResponse = z.infer<typeof entryDetailsResponseSchema>;

export const closingBlockerSchema = z.enum(['drafts', 'month-not-over', 'earlier-month-open']);
export type ClosingBlocker = z.infer<typeof closingBlockerSchema>;
export const closingResponseSchema = z.object({
  year: z.number().int(),
  years: z.array(z.number().int()),
  months: z.array(z.object({ month: monthSchema, status: z.enum(['unused', 'closed', 'open']), entryCount: z.number().int() })),
  next: z
    .object({
      year: z.number().int(),
      month: monthSchema,
      blockers: z.array(closingBlockerSchema),
      drafts: z.number().int(),
      withoutReceipt: z.number().int(),
      negativeAccounts: z.array(z.object({ id: idSchema, name: z.string(), balanceCents: z.number().int() })),
    })
    .nullable(),
  yearClosed: z.boolean(),
  canCloseYear: z.boolean(),
  openings: z.array(z.object({ id: idSchema, name: z.string(), balanceCents: z.number().int() })),
  chain: z.object({ length: z.number().int(), brokenAt: z.string().nullable(), intact: z.boolean() }),
  canClose: z.boolean(),
});
export type ClosingResponse = z.infer<typeof closingResponseSchema>;
export const closeMonthBodySchema = z.object({ year: z.number().int().min(2000).max(2100), month: monthSchema });
export type CloseMonthBody = z.infer<typeof closeMonthBodySchema>;
export const closeYearBodySchema = closeMonthBodySchema.pick({ year: true });
export type CloseYearBody = z.infer<typeof closeYearBodySchema>;

export const accountingReportQuerySchema = accountingYearQuerySchema.extend({ ensembleId: idSchema.optional() });
export type AccountingReportQuery = z.infer<typeof accountingReportQuerySchema>;
export const accountingReportExportQuerySchema = accountingReportQuerySchema.extend({ format: z.enum(['pdf', 'xlsx']) });
export type AccountingReportExportQuery = z.infer<typeof accountingReportExportQuerySchema>;

const resultShape = { incomeCents: z.number().int(), expenseCents: z.number().int(), resultCents: z.number().int() };
export const accountingReportResponseSchema = z.object({
  year: z.number().int(),
  years: z.array(z.number().int()),
  ensembles: z.array(refSchema),
  complete: z.boolean(),
  provisional: z.boolean(),
  spheres: z.array(z.object({ sphere: sphereSchema.nullable(), ...resultShape, previousCents: z.number().int(), categories: z.array(z.object({ name: z.string(), amountCents: z.number().int() })) })),
  total: z.object({ ...resultShape, previousCents: z.number().int() }),
  assets: z.array(z.object({ id: idSchema, name: z.string(), startCents: z.number().int(), endCents: z.number().int() })),
  assetsTotal: z.object({ startCents: z.number().int(), endCents: z.number().int(), transfersCents: z.number().int() }),
  areas: z.array(z.object({ id: idSchema.nullable(), name: z.string().nullable(), ...resultShape })),
  projects: z.array(z.object({ id: idSchema, name: z.string(), ensemble: z.string().nullable(), finished: z.boolean(), ...resultShape })),
});
export type AccountingReportResponse = z.infer<typeof accountingReportResponseSchema>;

export const accountingOverviewResponseSchema = z.object({
  year: z.number().int(),
  openMonth: z.object({ year: z.number().int(), month: monthSchema }).nullable(),
  accounts: z.array(accountSchema),
  complete: z.boolean(),
  drafts: z.number().int(),
  openReceipts: z.number().int(),
  withoutReceipt: z.number().int(),
  openQuestions: z.number().int(),
  openClaims: z.number().int(),
  business: z.object({ incomeCents: z.number().int(), limitCents: z.number().int(), warnCents: z.number().int() }).nullable(),
  totals: z.object(resultShape),
  latest: z.array(entryRowSchema),
});
export type AccountingOverviewResponse = z.infer<typeof accountingOverviewResponseSchema>;
export const accountingNavCountsResponseSchema = z.object({ drafts: z.number().int(), openReceipts: z.number().int(), openClaims: z.number().int(), canClaim: z.boolean() });
export type AccountingNavCountsResponse = z.infer<typeof accountingNavCountsResponseSchema>;

export const cashAuditResponseSchema = z.object({
  year: z.number().int(),
  years: z.array(z.number().int()),
  status: z.enum(['open', 'finished']),
  finishedAt: isoDateTimeSchema.nullable(),
  finishedBy: z.string().nullable(),
  yearClosed: z.boolean(),
  auditors: z.array(z.object({ id: idSchema, name: z.string(), alsoBooks: z.boolean() })),
  balances: z.array(
    z.object({
      accountId: idSchema,
      name: z.string(),
      expectedCents: z.number().int(),
      wasNegative: z.boolean(),
      countedCents: z.number().int().nullable(),
      receipt: z.object({ id: idSchema, fileName: z.string() }).nullable(),
      checkedBy: z.string().nullable(),
    }),
  ),
  questions: z.array(
    z.object({
      id: idSchema,
      status: z.enum(['open', 'done']),
      entry: z.object({ id: idSchema, number: z.string(), text: z.string(), amountCents: z.number().int() }),
      messages: z.array(z.object({ id: idSchema, by: z.string(), at: isoDateTimeSchema, text: z.string() })),
      canAnswer: z.boolean(),
    }),
  ),
  canAudit: z.boolean(),
  canFinish: z.boolean(),
});
export type CashAuditResponse = z.infer<typeof cashAuditResponseSchema>;

export const setAuditBalanceBodySchema = z.object({ year: z.number().int().min(2000).max(2100), accountId: idSchema, countedCents: amountSchema.nullable(), receiptId: idSchema.nullable() });
export type SetAuditBalanceBody = z.infer<typeof setAuditBalanceBodySchema>;
export const askQuestionBodySchema = z.object({ year: z.number().int().min(2000).max(2100), entryNumber: z.string().trim().min(1).max(40), text: z.string().trim().min(1).max(QUESTION_MAX) });
export type AskQuestionBody = z.infer<typeof askQuestionBodySchema>;
export const answerQuestionBodySchema = z.object({ text: z.string().trim().min(1).max(QUESTION_MAX) });
export type AnswerQuestionBody = z.infer<typeof answerQuestionBodySchema>;

export const receiptFileQuerySchema = z.object({ download: queryBoolean.optional() });
export type ReceiptFileQuery = z.infer<typeof receiptFileQuerySchema>;
