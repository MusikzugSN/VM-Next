import { Inject, Injectable, Logger } from '@nestjs/common';
import { SessionStore } from '../access/session.store';
import { OIDC_CLIENT, type IOidcClient } from './oidc.client';

const EARLY_REFRESH_MS = 30_000;

@Injectable()
export class IdpTokenService {
  private readonly logger = new Logger(IdpTokenService.name);

  constructor(
    @Inject(SessionStore) private readonly sessions: SessionStore,
    @Inject(OIDC_CLIENT) private readonly oidc: IOidcClient,
  ) {}

  async accessToken(sessionId: string, now = Date.now()): Promise<string | null> {
    const session = await this.sessions.get(sessionId, now);
    const tokens = session?.idpTokens;
    if (!tokens) return null;
    if (tokens.expiresAt === null || tokens.expiresAt - EARLY_REFRESH_MS > now) return tokens.accessToken;
    if (!tokens.refreshToken) return null;
    try {
      const fresh = await this.oidc.refresh(tokens.refreshToken);
      await this.sessions.updateIdpTokens(sessionId, fresh, now);
      return fresh.accessToken;
    } catch (error) {
      this.logger.warn(`Token refresh failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }
}
