import type { IdpInvite } from '@vm-web/shared';
import { idpRequest, IdpRequestError, type CreatedIdpUser, type FetchLike, type IdentityProviderAdmin, type NewIdpUser } from './identity-provider';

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
    const subject = created.headers.get('location')?.split('/').pop() || (await this.subjectOf(token, user.username));
    if (invite !== 'email' || !user.email) return { subject, inviteLink: null, inviteSent: false };
    try {
      await idpRequest(this.fetcher, `${this.adminBase}/users/${encodeURIComponent(subject)}/execute-actions-email?lifespan=${INVITE_LIFESPAN_SECONDS}`, token, 'PUT', ['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
      return { subject, inviteLink: null, inviteSent: true };
    } catch (error) {
      if (error instanceof IdpRequestError) return { subject, inviteLink: null, inviteSent: false };
      throw error;
    }
  }

  private async subjectOf(token: string, username: string): Promise<string> {
    const found = await idpRequest(this.fetcher, `${this.adminBase}/users?exact=true&username=${encodeURIComponent(username)}`, token, 'GET');
    const users = (await found.json().catch(() => [])) as unknown;
    const id = Array.isArray(users) ? (users as Array<{ id?: unknown; username?: unknown }>).find((u) => u.username === username)?.id : undefined;
    if (typeof id !== 'string' || !id) throw new IdpRequestError(502, 'Keycloak created the user but returned no id');
    return id;
  }
}
