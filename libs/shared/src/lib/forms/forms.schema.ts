import * as z from "zod";
import {
  idSchema,
  isoDateSchema,
  isoDateTimeSchema,
} from "../common/ids.schema";
import { CONSENT_LIMITS } from "../privacy/consents.schema";
import { FORM_CODE_PATTERN, normalizeFormCode } from "./form-code";

export const formCodeSchema = z
  .string()
  .trim()
  .max(64)
  .transform((value) => normalizeFormCode(value) ?? value)
  .pipe(z.string().regex(FORM_CODE_PATTERN));

export const formCodeParamsSchema = z.object({ code: formCodeSchema });
export type FormCodeParams = z.infer<typeof formCodeParamsSchema>;

export const FORM_BATCH_LIMITS = { members: 500 } as const;

export const issueBatchBodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("open-consents") }),
  z.object({ kind: z.literal("ensemble"), ensembleId: idSchema }),
  z.object({
    kind: z.literal("members"),
    memberIds: z.array(idSchema).min(1).max(FORM_BATCH_LIMITS.members),
    replaceOpen: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("import"), importRunId: idSchema }),
]);
export type IssueBatchBody = z.infer<typeof issueBatchBodySchema>;

export const issueBatchResponseSchema = z.object({
  batchId: idSchema,
  count: z.number().int(),
});
export type IssueBatchResponse = z.infer<typeof issueBatchResponseSchema>;

export const formBatchCheckBodySchema = z.object({
  memberIds: z.array(idSchema).min(1).max(FORM_BATCH_LIMITS.members),
});
export type FormBatchCheckBody = z.infer<typeof formBatchCheckBodySchema>;

export const formBatchCheckResponseSchema = z.object({
  eligible: z.array(idSchema),
  withOpenForm: z.array(idSchema),
});
export type FormBatchCheckResponse = z.infer<
  typeof formBatchCheckResponseSchema
>;

export const formBatchParamsSchema = z.object({ batchId: idSchema });
export type FormBatchParams = z.infer<typeof formBatchParamsSchema>;

export const FORM_STATES = [
  "open",
  "used",
  "expired",
  "locked",
  "invalidated",
] as const;
export type FormState = (typeof FORM_STATES)[number];

export const formsOverviewResponseSchema = z.object({
  batches: z.array(
    z.object({
      id: idSchema,
      createdAt: isoDateTimeSchema,
      kind: z.enum(["open-consents", "ensemble", "members", "import"]),
      ensembleName: z.string().nullable(),
      createdBy: z.string().nullable(),
      count: z.number().int(),
      returned: z.number().int(),
      expired: z.number().int(),
      pdfAvailable: z.boolean(),
    }),
  ),
  recent: z.array(
    z.object({
      memberId: idSchema,
      name: z.string(),
      via: z.enum(["paper", "online"]),
      granted: z.array(z.string()),
      grantedBy: z.string().nullable(),
      recordedBy: z.string().nullable(),
      at: isoDateTimeSchema,
    }),
  ),
  openConsents: z.number().int(),
  ensembles: z.array(z.object({ id: idSchema, name: z.string() })),
  today: isoDateSchema,
});
export type FormsOverviewResponse = z.infer<typeof formsOverviewResponseSchema>;

export const formLookupQuerySchema = z.object({ code: formCodeSchema });
export type FormLookupQuery = z.infer<typeof formLookupQuerySchema>;

export const formLookupResponseSchema = z.object({
  code: z.string(),
  state: z.enum(FORM_STATES),
  issuedOn: isoDateSchema,
  validUntil: isoDateSchema,
  textsFrom: isoDateSchema.nullable(),
  member: z.object({
    id: idSchema,
    name: z.string(),
    memberNumber: z.string(),
    age: z.number().int().nullable(),
    needsGuardian: z.boolean(),
  }),
  guardians: z.array(z.string()),
  types: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      current: z.enum(["granted", "revoked", "open"]),
    }),
  ),
  today: isoDateSchema,
});
export type FormLookupResponse = z.infer<typeof formLookupResponseSchema>;

export const PAPER_DECISIONS = ["yes", "no"] as const;

export const recordPaperBodySchema = z.object({
  decisions: z
    .array(
      z.object({
        consentTypeId: idSchema,
        decision: z.enum(PAPER_DECISIONS).nullable(),
      }),
    )
    .max(CONSENT_LIMITS.types)
    .refine(
      (d) => new Set(d.map((x) => x.consentTypeId)).size === d.length,
      "duplicate consent type",
    ),
  receivedOn: isoDateSchema,
  grantedBy: z.string().trim().min(1).max(CONSENT_LIMITS.grantedBy).nullable(),
});
export type RecordPaperBody = z.infer<typeof recordPaperBodySchema>;

export const invalidateFormBodySchema = z.object({
  reissue: z.boolean().default(false),
});
export type InvalidateFormBody = z.infer<typeof invalidateFormBodySchema>;

export const invalidateFormResponseSchema = z.object({
  batchId: idSchema.nullable(),
});
export type InvalidateFormResponse = z.infer<
  typeof invalidateFormResponseSchema
>;

const consentCodeType = z.object({
  id: idSchema,
  name: z.string(),
  text: z.string(),
});

export const consentCodeResponseSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("anonymous"),
    code: z.string(),
    clubName: z.string(),
    initials: z.string(),
    validUntil: isoDateSchema,
    types: z.array(consentCodeType),
  }),
  z.object({
    state: z.literal("self"),
    code: z.string(),
    clubName: z.string(),
    name: z.string(),
    validUntil: isoDateSchema,
    needsGuardian: z.boolean(),
    types: z.array(
      consentCodeType.extend({
        current: z.enum(["granted", "revoked", "open"]),
      }),
    ),
  }),
  z.object({ state: z.literal("quick-entry"), code: z.string() }),
  z.object({ state: z.literal("foreign") }),
  z.object({ state: z.enum(["expired", "used", "locked", "invalid"]) }),
]);
export type ConsentCodeResponse = z.infer<typeof consentCodeResponseSchema>;

export const verifyConsentCodeBodySchema = z.object({
  birthDate: isoDateSchema,
});
export type VerifyConsentCodeBody = z.infer<typeof verifyConsentCodeBodySchema>;

export const verifyConsentCodeResponseSchema = z.object({
  token: z.string(),
  name: z.string(),
  needsGuardian: z.boolean(),
  types: z.array(
    z.object({ id: idSchema, current: z.enum(["granted", "revoked", "open"]) }),
  ),
});
export type VerifyConsentCodeResponse = z.infer<
  typeof verifyConsentCodeResponseSchema
>;

export const submitConsentCodeBodySchema = z.object({
  token: z.string().min(16).max(200).nullable(),
  decisions: z
    .array(
      z.object({
        consentTypeId: idSchema,
        decision: z.enum(["granted", "revoked"]),
      }),
    )
    .min(1)
    .max(CONSENT_LIMITS.types)
    .refine(
      (d) => new Set(d.map((x) => x.consentTypeId)).size === d.length,
      "duplicate consent type",
    ),
  grantedBy: z.string().trim().min(1).max(CONSENT_LIMITS.grantedBy).nullable(),
});
export type SubmitConsentCodeBody = z.infer<typeof submitConsentCodeBodySchema>;
