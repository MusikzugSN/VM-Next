import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { statuteKeySchema, STATUTE_LIMITS } from '../member-settings/statute.schema';

export const MAILING_LIMITS = { name: 100, subject: 200, body: 20_000, ensembles: 50, keys: 30, lists: 100, templates: 100 } as const;

export const MAIL_PLACEHOLDERS = ['anrede', 'vorname', 'nachname', 'kind_vorname'] as const;
export type MailPlaceholder = (typeof MAIL_PLACEHOLDERS)[number];
export type MailValues = Record<MailPlaceholder, string>;

const PLACEHOLDER_PATTERN = /\{([a-z_]+)\}/g;

export function unknownPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER_PATTERN)].map((m) => m[1]).filter((name) => !(MAIL_PLACEHOLDERS as readonly string[]).includes(name)))];
}

export function renderMailText(text: string, values: MailValues): string {
  return text.replace(PLACEHOLDER_PATTERN, (match, name: string) => ((MAIL_PLACEHOLDERS as readonly string[]).includes(name) ? values[name as MailPlaceholder] : match));
}

export const RECIPIENT_TARGETS = ['members', 'guardians', 'both'] as const;
export type RecipientTarget = (typeof RECIPIENT_TARGETS)[number];

const age = z.number().int().min(0).max(STATUTE_LIMITS.age).nullable();

export const recipientFilterSchema = z
  .object({
    ensembleIds: z.array(idSchema).max(MAILING_LIMITS.ensembles),
    statusKeys: z.array(statuteKeySchema).max(MAILING_LIMITS.keys),
    modelKeys: z.array(statuteKeySchema).max(MAILING_LIMITS.keys),
    minAge: age,
    maxAge: age,
    votingOnly: z.boolean(),
    qualificationTypeId: idSchema.nullable(),
    target: z.enum(RECIPIENT_TARGETS),
  })
  .refine((f) => f.minAge === null || f.maxAge === null || f.minAge <= f.maxAge, { path: ['maxAge'], message: 'maxAge < minAge' });
export type RecipientFilter = z.infer<typeof recipientFilterSchema>;

export const EMPTY_RECIPIENT_FILTER: RecipientFilter = {
  ensembleIds: [],
  statusKeys: [],
  modelKeys: [],
  minAge: null,
  maxAge: null,
  votingOnly: false,
  qualificationTypeId: null,
  target: 'members',
};

const option = z.object({ key: z.string(), name: z.string() });
export const mailingFilterOptionsResponseSchema = z.object({
  ensembles: z.array(z.object({ id: idSchema, name: z.string() })),
  statuses: z.array(option),
  models: z.array(option),
  qualificationTypes: z.array(z.object({ id: idSchema, name: z.string() })),
  mailConfigured: z.boolean(),
  canSend: z.boolean(),
});
export type MailingFilterOptionsResponse = z.infer<typeof mailingFilterOptionsResponseSchema>;

export const resolveRecipientsBodySchema = z.object({ filter: recipientFilterSchema, necessary: z.boolean() });
export type ResolveRecipientsBody = z.infer<typeof resolveRecipientsBodySchema>;

export const RECIPIENT_EXCLUSIONS = ['no-email', 'invalid-email', 'no-consent'] as const;
export const resolvedRecipientsResponseSchema = z.object({
  complete: z.boolean(),
  recipients: z.array(z.object({ email: z.string(), name: z.string(), via: z.enum(['member', 'guardian']), forNames: z.array(z.string()) })),
  excluded: z.array(z.object({ member: z.object({ id: idSchema, name: z.string() }), reason: z.enum(RECIPIENT_EXCLUSIONS) })),
});
export type ResolvedRecipientsResponse = z.infer<typeof resolvedRecipientsResponseSchema>;

const nameSchema = z.string().trim().min(1).max(MAILING_LIMITS.name);

export const recipientListSchema = z.object({ id: idSchema, name: z.string(), filter: recipientFilterSchema, updatedAt: z.string(), updatedBy: z.string().nullable() });
export const recipientListsResponseSchema = z.object({ items: z.array(recipientListSchema) });
export type RecipientListsResponse = z.infer<typeof recipientListsResponseSchema>;

export const saveRecipientListBodySchema = z.object({ name: nameSchema, filter: recipientFilterSchema });
export type SaveRecipientListBody = z.infer<typeof saveRecipientListBodySchema>;

export const recipientListParamsSchema = z.object({ listId: idSchema });
export type RecipientListParams = z.infer<typeof recipientListParamsSchema>;

const subjectSchema = z.string().trim().min(1).max(MAILING_LIMITS.subject);
const bodySchema = z.string().trim().min(1).max(MAILING_LIMITS.body);

export const mailTemplateSchema = z.object({ id: idSchema, name: z.string(), subject: z.string(), body: z.string(), necessary: z.boolean(), updatedAt: z.string() });
export const mailTemplatesResponseSchema = z.object({ items: z.array(mailTemplateSchema) });
export type MailTemplatesResponse = z.infer<typeof mailTemplatesResponseSchema>;

export const saveMailTemplateBodySchema = z.object({ id: idSchema.nullable(), name: nameSchema, subject: subjectSchema, body: bodySchema, necessary: z.boolean() });
export type SaveMailTemplateBody = z.infer<typeof saveMailTemplateBodySchema>;

export const mailTemplateParamsSchema = z.object({ templateId: idSchema });
export type MailTemplateParams = z.infer<typeof mailTemplateParamsSchema>;

export const sendMailBodySchema = z.object({ filter: recipientFilterSchema, listId: idSchema.nullable(), subject: subjectSchema, body: bodySchema, necessary: z.boolean() });
export type SendMailBody = z.infer<typeof sendMailBodySchema>;

export const sendMailResponseSchema = z.object({ sendId: idSchema, recipients: z.number().int() });
export type SendMailResponse = z.infer<typeof sendMailResponseSchema>;

export const testMailBodySchema = z.object({ subject: subjectSchema, body: bodySchema, necessary: z.boolean() });
export type TestMailBody = z.infer<typeof testMailBodySchema>;

export const testMailResponseSchema = z.object({ sentTo: z.string() });
export type TestMailResponse = z.infer<typeof testMailResponseSchema>;

export const MAIL_SEND_STATES = ['queued', 'sending', 'done'] as const;
export const mailHistoryResponseSchema = z.object({
  items: z.array(
    z.object({
      id: idSchema,
      createdAt: z.string(),
      by: z.string(),
      listName: z.string().nullable(),
      subject: z.string(),
      necessary: z.boolean(),
      recipients: z.number().int(),
      sent: z.number().int(),
      failed: z.number().int(),
      state: z.enum(MAIL_SEND_STATES),
    }),
  ),
});
export type MailHistoryResponse = z.infer<typeof mailHistoryResponseSchema>;

export const unsubscribeBodySchema = z.object({ token: z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/) });
export type UnsubscribeBody = z.infer<typeof unsubscribeBodySchema>;

export const unsubscribeResponseSchema = z.object({ unsubscribedOn: isoDateSchema });
export type UnsubscribeResponse = z.infer<typeof unsubscribeResponseSchema>;
