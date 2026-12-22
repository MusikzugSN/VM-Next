import { Inject, Injectable } from '@nestjs/common';
import { APP_QUERY, APP_ROUTES, appPath, type IdpAccountResult } from '@vm-web/shared';
import type { RequestAuth } from '../access/decorators';
import { SessionStore, type IdpAccountAction } from '../access/session.store';
import type { IdentityClaims } from './oidc.client';
import { OIDC_CLIENT, type IOidcClient } from './oidc.client';
import { USERS_REPOSITORY, type IUsersRepository } from './users.repository';

export type IdpAccountHandler = (auth: RequestAuth, action: IdpAccountAction, accessToken: string) => Promise<IdpAccountResult>;

@Injectable()
export class IdpActionService {
  private handler: IdpAccountHandler | null = null;

  constructor(
    @Inject(SessionStore) private readonly sessions: SessionStore,
    @Inject(OIDC_CLIENT) private readonly oidc: IOidcClient,
    @Inject(USERS_REPOSITORY) private readonly users: IUsersRepository,
  ) {}

  onAccount(handler: IdpAccountHandler): void {
    this.handler = handler;
  }

  async start(sessionId: string, action: Omit<IdpAccountAction, 'sessionHash'>): Promise<{ redirect: string; state: string }> {
    const request = await this.oidc.createLoginRequest();
    await this.sessions.saveLoginState(request.state, {
      codeVerifier: request.codeVerifier,
      nonce: request.nonce,
      returnTo: this.resultPath(action.memberId, 'created'),
      action: { ...action, sessionHash: this.sessions.hash(sessionId) },
    });
    return { redirect: request.url, state: request.state };
  }

  startedBy(action: IdpAccountAction, auth: RequestAuth | undefined): auth is RequestAuth {
    return !!auth && auth.user.id === action.userId && this.sessions.hash(auth.sessionId) === action.sessionHash;
  }

  async finish(action: IdpAccountAction, auth: RequestAuth, claims: IdentityClaims): Promise<IdpAccountResult> {
    if ((await this.users.subjectOf(auth.user.id)) !== claims.sub) return 'other-person';
    if (!this.handler || !claims.accessToken) return 'unavailable';
    return this.handler(auth, action, claims.accessToken);
  }

  resultPath(memberId: string, result: IdpAccountResult): string {
    return appPath(APP_ROUTES.members.member, { memberId }, { [APP_QUERY.tab]: 'privacy', [APP_QUERY.account]: result });
  }
}
