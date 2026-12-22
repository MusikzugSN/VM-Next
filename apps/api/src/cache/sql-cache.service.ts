import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { and, eq, gt, lte } from 'drizzle-orm';

import { DATABASE, type Database } from '../db/database';
import { cacheEntries } from '../db/schema';
import type { ICacheService } from './cache.service';
import { describeError } from '../common/logging/describe-error';

const SWEEP_INTERVAL_MS = 10 * 60_000;

@Injectable()
export class SqlCacheService implements ICacheService, OnModuleDestroy {
  private readonly logger = new Logger(SqlCacheService.name);
  private readonly sweeper = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);

  constructor(@Inject(DATABASE) private readonly db: Database) {
    this.sweeper.unref();
  }

  async get<T>(key: string): Promise<T | undefined> {
    const [row] = await this.db
      .select({ value: cacheEntries.value })
      .from(cacheEntries)
      .where(and(eq(cacheEntries.key, key), gt(cacheEntries.expiresAt, new Date())));
    return row ? (row.value as T) : undefined;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    if (!(ttlSeconds > 0)) throw new RangeError(`ttlSeconds must be positive, got ${ttlSeconds}`);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await this.db
      .insert(cacheEntries)
      .values({ key, value: value as unknown, expiresAt })
      .onDuplicateKeyUpdate({ set: { value: value as unknown, expiresAt } });
  }

  async delete(key: string): Promise<void> {
    await this.db.delete(cacheEntries).where(eq(cacheEntries.key, key));
  }

  async sweep(): Promise<number> {
    try {
      const [result] = await this.db.delete(cacheEntries).where(lte(cacheEntries.expiresAt, new Date()));
      return result.affectedRows;
    } catch (error) {
      this.logger.warn(`Sweeping expired cache entries failed: ${describeError(error)}`);
      return 0;
    }
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }
}
