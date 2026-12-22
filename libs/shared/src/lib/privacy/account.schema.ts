import * as z from 'zod';
import { idSchema, isoDateSchema, isoDateTimeSchema } from '../common/ids.schema';
import { consentFormSchema } from '../member-settings/consent-effects.schema';

export const IDP_KINDS = ['keycloak', 'authentik', 'pocket-id', 'other'] as const;
export type IdpKind = (typeof IDP_KINDS)[number];
export const ACCOUNT_STATES = ['none', 'pending', 'active', 'blocked'] as const;
export const IDP_INVITES = ['email', 'link'] as const;
export type IdpInvite = (typeof IDP_INVITES)[number];

export const memberAccountResponseSchema = z.object({
  state: z.enum(ACCOUNT_STATES),
  permission: z.object({ granted: z.boolean(), decidedOn: isoDateSchema.nullable(), form: consentFormSchema.nullable() }),
  account: z.object({ userId: idSchema, name: z.string(), email: z.string().nullable(), lastLoginAt: isoDateTimeSchema.nullable(), linkedAt: isoDateTimeSchema.nullable() }).nullable(),
  pending: z.object({ since: isoDateTimeSchema, username: z.string().nullable() }).nullable(),
  idp: z.object({ kind: z.enum(IDP_KINDS), managed: z.boolean(), invites: z.array(z.enum(IDP_INVITES)), adminUrl: z.string().nullable(), host: z.string() }),
  proposal: z.object({ firstName: z.string(), lastName: z.string(), email: z.string().nullable(), username: z.string() }),
  canWrite: z.boolean(),
});
export type MemberAccountResponse = z.infer<typeof memberAccountResponseSchema>;

export const confirmAccountPermissionBodySchema = z.object({
  decidedOn: isoDateSchema,
  form: consentFormSchema.exclude(['form-code', 'import']),
  grantedBy: z.string().trim().min(1).max(200).nullable().default(null),
});
export type ConfirmAccountPermissionBody = z.infer<typeof confirmAccountPermissionBodySchema>;

export const createIdpAccountBodySchema = z.object({ username: z.string().trim().min(2).max(100).regex(/^[a-z0-9._-]+$/), invite: z.enum(IDP_INVITES) });
export type CreateIdpAccountBody = z.infer<typeof createIdpAccountBodySchema>;

export const startIdpAccountResponseSchema = z.object({ redirect: z.url() });
export type StartIdpAccountResponse = z.infer<typeof startIdpAccountResponseSchema>;

export const IDP_ACCOUNT_RESULTS = ['created', 'invite-failed', 'not-saved', 'cancelled', 'expired', 'other-person', 'rejected', 'unavailable', 'not-possible'] as const;
export type IdpAccountResult = (typeof IDP_ACCOUNT_RESULTS)[number];

export const idpInviteResponseSchema = z.object({ inviteLink: z.string().nullable() });
export type IdpInviteResponse = z.infer<typeof idpInviteResponseSchema>;

export const linkAccountBodySchema = z.object({ userId: idSchema });
export type LinkAccountBody = z.infer<typeof linkAccountBodySchema>;

export const linkableAccountsResponseSchema = z.object({ items: z.array(z.object({ id: idSchema, name: z.string(), email: z.string().nullable() })) });
export type LinkableAccountsResponse = z.infer<typeof linkableAccountsResponseSchema>;

export function usernameProposal(firstName: string, lastName: string): string {
  const clean = (value: string) =>
    value
      .toLocaleLowerCase('de')
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  return [clean(firstName), clean(lastName)].filter(Boolean).join('.') || 'mitglied';
}
