import type { IdpInvite } from '@vm-web/shared';
import { idpRequest, IdpRequestError, type CreatedIdpUser, type FetchLike, type IdentityProviderAdmin, type NewIdpUser } from './identity-provider';

export class AuthentikAdmin implements IdentityProviderAdmin {
  readonly kind = 'authentik' as const;
  readonly invites: readonly IdpInvite[] = ['link'];

  constructor(
    private readonly apiBase: string,
    private readonly fetcher: FetchLike,
  ) {}

  static apiBaseFor(issuer: string): string {
    return `${new URL(issuer).origin}/api/v3`;
  }

  async createUser(token: string, user: NewIdpUser): Promise<CreatedIdpUser> {
    const created = await idpRequest(this.fetcher, `${this.apiBase}/core/users/`, token, 'POST', {
      username: user.username,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email ?? '',
      is_active: true,
      path: 'users',
    });
    const body = (await created.json()) as { pk?: number };
    if (body.pk === undefined) return { subject: null, inviteLink: null, inviteSent: false };
    try {
      const recovery = await idpRequest(this.fetcher, `${this.apiBase}/core/users/${body.pk}/recovery/`, token, 'POST');
      const link = ((await recovery.json()) as { link?: string }).link ?? null;
      return { subject: null, inviteLink: link, inviteSent: link !== null };
    } catch (error) {
      if (error instanceof IdpRequestError) return { subject: null, inviteLink: null, inviteSent: false };
      throw error;
    }
  }
}
