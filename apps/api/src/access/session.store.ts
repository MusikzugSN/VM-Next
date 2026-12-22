import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { IdpInvite } from '@vm-web/shared';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { AppConfig } from '../config/app-config.service';

export interface SessionData {
  userId: string;
  csrfToken: string;
  createdAt: number;
  lastSeenAt: number;
  absoluteExpiresAt: number;
  idToken: string | null;
}

export interface IdpAccountAction {
  sessionHash: string;
  userId: string;
  memberId: string;
  username: string;
  invite: IdpInvite;
}

export interface LoginState {
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  action?: IdpAccountAction;
}

const DAY_MS = 86_400_000;
const LOGIN_TTL_SECONDS = 600;
const TOUCH_INTERVAL_MS = 60_000;

const randomToken = () => randomBytes(32).toString('base64url');
export const SESSION_KEY_PREFIX = 'session:';
const hashOf = (value: string) => createHash('sha256').update(value).digest('base64url');
const sessionKey = (id: string) => `${SESSION_KEY_PREFIX}${hashOf(id)}`;
const loginKey = (state: string) => `login:${hashOf(state)}`;

@Injectable()
export class SessionStore {
  constructor(
    @Inject(CACHE_SERVICE) private readonly cache: ICacheService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  hash(id: string): string {
    return hashOf(id);
  }

  get idleTtlMs(): number {
    return this.config.get('SESSION_IDLE_TTL_DAYS') * DAY_MS;
  }

  get absoluteTtlMs(): number {
    return this.config.get('SESSION_ABSOLUTE_TTL_DAYS') * DAY_MS;
  }

  async create(userId: string, idToken: string | null, now = Date.now()): Promise<{ id: string; data: SessionData }> {
    const id = randomToken();
    const data: SessionData = {
      userId,
      csrfToken: randomToken(),
      createdAt: now,
      lastSeenAt: now,
      absoluteExpiresAt: now + this.absoluteTtlMs,
      idToken,
    };
    await this.write(id, data, now);
    return { id, data };
  }

  async get(id: string, now = Date.now()): Promise<SessionData | undefined> {
    const data = await this.cache.get<SessionData>(sessionKey(id));
    if (!data) return undefined;
    if (data.absoluteExpiresAt <= now) {
      await this.destroy(id);
      return undefined;
    }
    if (now - data.lastSeenAt >= TOUCH_INTERVAL_MS) {
      data.lastSeenAt = now;
      await this.write(id, data, now);
    }
    return data;
  }

  async destroy(id: string): Promise<void> {
    await this.cache.delete(sessionKey(id));
  }

  async saveLoginState(state: string, value: LoginState): Promise<void> {
    await this.cache.set(loginKey(state), value, LOGIN_TTL_SECONDS);
  }

  async takeLoginState(state: string): Promise<LoginState | undefined> {
    const value = await this.cache.get<LoginState>(loginKey(state));
    if (value) await this.cache.delete(loginKey(state));
    return value;
  }

  private async write(id: string, data: SessionData, now: number): Promise<void> {
    const ttlMs = Math.min(this.idleTtlMs, data.absoluteExpiresAt - now);
    await this.cache.set(sessionKey(id), data, Math.max(1, Math.ceil(ttlMs / 1000)));
  }
}
