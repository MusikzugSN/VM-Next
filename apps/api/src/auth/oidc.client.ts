import { Inject, Injectable, Logger } from '@nestjs/common';
import { API_PREFIX } from '@vm-web/shared';
import * as oidc from 'openid-client';
import { AppConfig } from '../config/app-config.service';

interface LoginRequest {
  url: string;
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface IdpTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
}

export interface IdentityClaims {
  sub: string;
  name: string | null;
  email: string | null;
  picture: string | null;
  idToken: string | null;
  emailVerified?: boolean;
  tokens?: IdpTokens | null;
}

function tokensOf(response: { access_token: string; refresh_token?: string; expires_in?: number }, now = Date.now()): IdpTokens {
  return { accessToken: response.access_token, refreshToken: response.refresh_token ?? null, expiresAt: response.expires_in ? now + response.expires_in * 1000 : null };
}

export const OIDC_CLIENT = Symbol('OidcClient');

export interface IOidcClient {
  createLoginRequest(): Promise<LoginRequest>;
  completeLogin(callbackQuery: string, checks: { state: string; nonce: string; codeVerifier: string }): Promise<IdentityClaims>;
  refresh(refreshToken: string): Promise<IdpTokens>;
  endSessionUrl(idToken: string | null, postLogoutRedirectUri: string): Promise<string | null>;
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

@Injectable()
export class OpenIdClient implements IOidcClient {
  private readonly logger = new Logger('OIDC');
  private configuration?: Promise<oidc.Configuration>;

  constructor(@Inject(AppConfig) private readonly config: AppConfig) {}

  get redirectUri(): string {
    return new URL(`${API_PREFIX}/auth/callback`, this.config.get('PUBLIC_BASE_URL')).toString();
  }

  async createLoginRequest(): Promise<LoginRequest> {
    const configuration = await this.discover();
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const url = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.redirectUri,
      scope: this.config.get('OIDC_SCOPES'),
      code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url: url.toString(), state, nonce, codeVerifier };
  }

  async completeLogin(
    callbackQuery: string,
    checks: { state: string; nonce: string; codeVerifier: string },
  ): Promise<IdentityClaims> {
    const configuration = await this.discover();
    const currentUrl = new URL(this.redirectUri);
    currentUrl.search = callbackQuery;
    const tokens = await oidc.authorizationCodeGrant(configuration, currentUrl, {
      pkceCodeVerifier: checks.codeVerifier,
      expectedState: checks.state,
      expectedNonce: checks.nonce,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    if (!claims) throw new Error('ID token missing');

    let name = text(claims['name']) ?? text(claims['preferred_username']);
    let email = text(claims['email']);
    let emailVerified = claims['email_verified'] === true;
    let picture = text(claims['picture']);
    if (!name || !email) {
      const info = await oidc.fetchUserInfo(configuration, tokens.access_token, claims.sub);
      name ??= text(info.name) ?? text(info.preferred_username);
      email ??= text(info.email);
      picture ??= text(info.picture);
      emailVerified ||= info.email_verified === true;
    }
    return { sub: claims.sub, name, email, picture, idToken: tokens.id_token ?? null, emailVerified, tokens: tokensOf(tokens) };
  }

  async refresh(refreshToken: string): Promise<IdpTokens> {
    const configuration = await this.discover();
    const response = await oidc.refreshTokenGrant(configuration, refreshToken);
    return { ...tokensOf(response), refreshToken: response.refresh_token ?? refreshToken };
  }

  async endSessionUrl(idToken: string | null, postLogoutRedirectUri: string): Promise<string | null> {
    try {
      const configuration = await this.discover();
      if (!configuration.serverMetadata().end_session_endpoint) return null;
      return oidc
        .buildEndSessionUrl(configuration, { post_logout_redirect_uri: postLogoutRedirectUri, ...(idToken ? { id_token_hint: idToken } : {}) })
        .toString();
    } catch (error) {
      this.logger.warn(`No logout at the identity server: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  private discover(): Promise<oidc.Configuration> {
    this.configuration ??= this.runDiscovery().catch((error: unknown) => {
      this.configuration = undefined;
      throw error;
    });
    return this.configuration;
  }

  private async runDiscovery(): Promise<oidc.Configuration> {
    const issuer = new URL(this.config.get('OIDC_ISSUER_URL'));
    const secret = this.config.get('OIDC_CLIENT_SECRET');
    const insecure = issuer.protocol === 'http:';
    if (insecure && this.config.isProduction) throw new Error('OIDC_ISSUER_URL must use https in production');
    const configuration = await oidc.discovery(
      issuer,
      this.config.get('OIDC_CLIENT_ID'),
      secret ? { client_secret: secret } : undefined,
      secret ? oidc.ClientSecretPost(secret) : oidc.None(),
      insecure ? { execute: [oidc.allowInsecureRequests] } : undefined,
    );
    this.logger.log(`Discovered ${configuration.serverMetadata().issuer}`);
    return configuration;
  }
}
