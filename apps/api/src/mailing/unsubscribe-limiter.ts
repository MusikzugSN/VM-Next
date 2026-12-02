import { Inject, Injectable } from '@nestjs/common';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { ProblemException } from '../common/problem-details/problem.exception';

export const UNSUBSCRIBE_LIMIT = { requests: 30, windowSeconds: 3600 };

@Injectable()
export class UnsubscribeLimiter {
  constructor(@Inject(CACHE_SERVICE) private readonly cache: ICacheService) {}

  async hit(ip: string): Promise<void> {
    const key = `mailing:unsubscribe:${ip}`;
    const count = (await this.cache.get<number>(key)) ?? 0;
    if (count >= UNSUBSCRIBE_LIMIT.requests) throw new ProblemException(429, 'rate-limited', 'Too many unsubscribe requests from this address');
    await this.cache.set(key, count + 1, UNSUBSCRIBE_LIMIT.windowSeconds);
  }
}
