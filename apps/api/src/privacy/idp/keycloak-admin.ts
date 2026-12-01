import type { IdpInvite } from '@vm-web/shared';
import { idpRequest, type CreatedIdpUser, type FetchLike, type IdentityProviderAdmin, type NewIdpUser } from './identity-provider';

const INVITE_LIFESPAN_SECONDS = 72 * 3600;

export class KeycloakAdmin implements IdentityProviderAdmin {
  readonly kind = 'keycloak' as const;
  readonly invites: readonly IdpInvite[] = ['email'];

  constructor(
    private readonly adminBase: string,
    private readonly fetcher: FetchLike,
  ) {}

  static adminBaseFor(issuer: string): string {
    return issuer.replace(/\/+$/, '').replace('/realms/', '/admin/realms/');
  }

  async createUser(token: string, user: NewIdpUser, invite: IdpInvite): Promise<CreatedIdpUser> {
    const created = await idpRequest(this.fetcher, `${this.adminBase}/users`, token, 'POST', {
      username: user.username,
      email: user.email ?? undefined,
      firstName: user.firstName,
      lastName: user.lastName,
      enabled: true,
      emailVerified: false,
    });
    const subject = created.headers.get('location')?.split('/').pop() ?? null;
    if (subject && invite === 'email' && user.email) {
      await idpRequest(this.fetcher, `${this.adminBase}/users/${encodeURIComponent(subject)}/execute-actions-email?lifespan=${INVITE_LIFESPAN_SECONDS}`, token, 'PUT', ['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
    }
    return { subject, inviteLink: null };
  }
}
