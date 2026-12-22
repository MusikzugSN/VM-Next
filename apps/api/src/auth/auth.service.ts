import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  API_PREFIX,
  APP_QUERY,
  APP_ROUTES,
  appPath,
  DEFAULT_APP_PATH,
  callbackQuerySchema,
  LOGGED_OUT_PATH,
  permissionScope,
  type IdpAccountResult,
  type LoginErrorCode,
  type LoginPageResponse,
  type LogoutResponse,
  type SessionResponse,
} from '@vm-web/shared';
import type { RequestAuth } from '../access/decorators';
import { SessionStore, type IdpAccountAction, type LoginState } from '../access/session.store';
import { httpUrlOrNull } from '../common/url';
import { AppConfig } from '../config/app-config.service';
import { LegalService } from '../legal/legal.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { IdpActionService } from './idp-action.service';
import { MemberLinkRepository } from './member-link.repository';
import { OIDC_CLIENT, type IdentityClaims, type IOidcClient } from './oidc.client';
import { USERS_REPOSITORY, type IUsersRepository } from './users.repository';

type CallbackResult =
  | { kind: 'success'; redirect: string; sessionId: string; csrfToken: string }
  | { kind: 'failure'; redirect: string }
  | { kind: 'action'; redirect: string };

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    @Inject(OIDC_CLIENT) private readonly oidc: IOidcClient,
    @Inject(USERS_REPOSITORY) private readonly users: IUsersRepository,
    @Inject(SessionStore) private readonly sessions: SessionStore,
    @Inject(ClubSettingsRepository) private readonly settings: ClubSettingsRepository,
    @Inject(AppConfig) private readonly config: AppConfig,
    @Inject(LegalService) private readonly legal: LegalService,
    @Inject(MemberLinkRepository) private readonly links: MemberLinkRepository,
    @Inject(IdpActionService) private readonly actions: IdpActionService,
  ) {}

  appUrl(path: string): string {
    return new URL(path, this.config.get('PUBLIC_BASE_URL')).toString();
  }

  async startLogin(returnTo: string | undefined): Promise<{ redirect: string; state: string }> {
    const request = await this.oidc.createLoginRequest();
    await this.sessions.saveLoginState(request.state, {
      codeVerifier: request.codeVerifier,
      nonce: request.nonce,
      returnTo: this.safeReturnTo(returnTo),
    });
    return { redirect: request.url, state: request.state };
  }

  private safeReturnTo(path: string | undefined): string {
    if (!path) return DEFAULT_APP_PATH;
    const base = this.config.get('PUBLIC_BASE_URL');
    const target = new URL(path, base);
    if (target.origin !== new URL(base).origin) return DEFAULT_APP_PATH;
    return `${target.pathname}${target.search}${target.hash}`;
  }

  async finishLogin(rawQuery: Record<string, unknown>, queryString: string, browserState: string | undefined, auth?: RequestAuth): Promise<CallbackResult> {
    const fail = (code: LoginErrorCode): CallbackResult => ({ kind: 'failure', redirect: this.appUrl(appPath(APP_ROUTES.login, {}, { [APP_QUERY.error]: code })) });

    const query = callbackQuerySchema.safeParse(rawQuery);
    if (!query.success) return fail('login-failed');
    const { state, code, error: idpError } = query.data;
    const loginState = state && state === browserState ? await this.sessions.takeLoginState(state) : undefined;
    if (idpError) this.logger.warn(`Identity server returned "${idpError}"`);
    if (state && loginState?.action) return this.finishAction(loginState.action, auth, code && !idpError ? () => this.claimsOf(queryString, state, loginState) : null);
    if (idpError) return fail('idp-error');
    if (!state || !code || !loginState) return fail('state-mismatch');

    let claims;
    try {
      claims = await this.claimsOf(queryString, state, loginState);
    } catch (error) {
      this.logger.warn(`Login failed: ${error instanceof Error ? error.message : String(error)}`);
      return fail('login-failed');
    }

    const user = await this.users.upsertOnLogin(claims, new Date());
    if (user.created) this.logger.log(`Account created for ${user.id}${user.isAdmin ? ' (first person, admin)' : ''}`);
    if (user.status === 'blocked') return { kind: 'failure', redirect: this.appUrl(APP_ROUTES.blocked) };

    await this.links.linkOnLogin(user.id, claims);
    const session = await this.sessions.create(user.id, claims.idToken);
    return {
      kind: 'success',
      redirect: this.appUrl(loginState.returnTo),
      sessionId: session.id,
      csrfToken: session.data.csrfToken,
    };
  }

  private claimsOf(queryString: string, state: string, loginState: LoginState): Promise<IdentityClaims> {
    return this.oidc.completeLogin(queryString, { state, nonce: loginState.nonce, codeVerifier: loginState.codeVerifier });
  }

  private async finishAction(action: IdpAccountAction, auth: RequestAuth | undefined, readClaims: (() => Promise<IdentityClaims>) | null): Promise<CallbackResult> {
    const end = (result: IdpAccountResult): CallbackResult => ({ kind: 'action', redirect: this.appUrl(this.actions.resultPath(action.memberId, result)) });
    if (!this.actions.startedBy(action, auth)) return end('expired');
    if (!readClaims) return end('cancelled');
    let claims;
    try {
      claims = await readClaims();
    } catch (error) {
      this.logger.warn(`Identity server action failed: ${error instanceof Error ? error.message : String(error)}`);
      return end('unavailable');
    }
    return end(await this.actions.finish(action, auth, claims));
  }

  async logout(sessionId: string): Promise<void> {
    await this.sessions.destroy(sessionId);
  }

  async logoutEverywhere(sessionId: string, idToken: string | null): Promise<LogoutResponse> {
    await this.sessions.destroy(sessionId);
    return { redirect: (await this.oidc.endSessionUrl(idToken, this.appUrl(LOGGED_OUT_PATH))) ?? LOGGED_OUT_PATH };
  }

  sessionResponse(auth: RequestAuth | undefined): SessionResponse {
    if (!auth) return { authenticated: false };
    const { user, access } = auth;
    const ref = (id: string) => ({ id, name: access.ensembleName(id) ?? '' });
    return {
      authenticated: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        pictureUrl: httpUrlOrNull(user.pictureUrl),
        isAdmin: user.isAdmin,
      },
      permissions: {
        club: [...access.club].filter((p) => permissionScope(p) === 'club').sort(),
        anyEnsemble: [...access.anyEnsemble].sort(),
        memberships: access.memberships.map((m) => ({
          ensemble: { id: m.ensembleId, name: m.ensembleName },
          role: { id: m.roleId, name: m.roleName },
        })),
        ensembles: [...access.byEnsemble].map(([id, permissions]) => ({ ensemble: ref(id), permissions: [...permissions].sort() })),
      },
    };
  }

  async loginPage(): Promise<LoginPageResponse> {
    const [s, legal] = await Promise.all([this.settings.get(), this.legal.links()]);
    return {
      clubName: s.clubName,
      logoUrl: s.logoFileKey ? `${API_PREFIX}/auth/branding/logo` : null,
      loginBanner: s.loginBanner,
      imprint: legal.imprint,
      privacy: legal.privacy,
      autoRedirect: s.loginAutoRedirect,
    };
  }
}
