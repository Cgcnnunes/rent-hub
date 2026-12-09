import { MillisecondsPerEnum } from '@rent-hub/contracts';

import type { RateLimit } from './auth/auth-policy.ts';
import type { RateLimiter, Secrets } from './auth/ports.ts';

const KEY_SEPARATOR = ':';

/** Stands in for the client address when the request does not carry one. */
export const UNKNOWN_CLIENT = 'unknown';

export interface LimitChecker {
  exceeds(limit: RateLimit, subject: string, now: Date): Promise<boolean>;

  key(limit: RateLimit, subject: string): Promise<string>;
}

export function retryAfterSeconds(limit: RateLimit, now: Date): number {
  const nowSeconds = Math.floor(now.getTime() / MillisecondsPerEnum.SECOND);

  return limit.windowSeconds - (nowSeconds % limit.windowSeconds);
}

export function createLimitChecker(
  rateLimiter: RateLimiter,
  secrets: Secrets,
): LimitChecker {
  async function key(limit: RateLimit, subject: string): Promise<string> {
    return `${limit.scope}${KEY_SEPARATOR}${await secrets.hashIdentifier(subject)}`;
  }

  return {
    async exceeds(limit, subject, now) {
      const count = await rateLimiter.increment(
        await key(limit, subject),
        limit.windowSeconds,
        now,
      );

      return count > limit.limit;
    },

    key,
  };
}
