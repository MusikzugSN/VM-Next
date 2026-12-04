import type { IdpInvite, IdpKind } from '@vm-web/shared';

export interface NewIdpUser {
  username: string;
  firstName: string;
  lastName: string;
  email: string | null;
}

export interface CreatedIdpUser {
  subject: string | null;
  inviteLink: string | null;
  inviteSent: boolean;
}

export interface IdentityProviderAdmin {
  readonly kind: IdpKind;
  readonly invites: readonly IdpInvite[];
  createUser(token: string, user: NewIdpUser, invite: IdpInvite): Promise<CreatedIdpUser>;
}

export class IdpRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function idpRequest(fetcher: FetchLike, url: string, token: string, method: string, body?: unknown): Promise<Response> {
  const response = await fetcher(url, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new IdpRequestError(response.status, `${method} ${new URL(url).pathname} answered ${response.status}`);
  return response;
}
