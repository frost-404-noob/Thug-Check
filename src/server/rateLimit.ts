import type { Request } from 'express';

export interface RateLimiter {
  check(ip: string): { allowed: boolean; remaining: number; retryAfterSec: number };
  reset(): void;
}

export interface DailyBudget {
  consume(): { allowed: boolean; remaining: number };
  remaining(): number;
  reset(): void;
}

export function extractClientIp(
  req: Pick<Request, 'headers' | 'socket'> & { ip?: string }
): string {
  const xff = req.headers['x-forwarded-for'];
  const rawXff = Array.isArray(xff) ? xff[xff.length - 1] : xff;

  if (typeof rawXff === 'string' && rawXff.trim().length > 0) {
    const parts = rawXff
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 64);
    if (parts.length > 0) {
      // Cloud Run's Google Front End appends the real client IP as the rightmost entry.
      return parts[parts.length - 1];
    }
  }

  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

export function createRateLimiter(maxRequests = 10, windowMs = 60_000): RateLimiter {
  const hits = new Map<string, number[]>();

  function pruneStale(now: number) {
    if (hits.size < 2000) return;
    for (const [key, timestamps] of hits.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, valid);
      }
    }
  }

  return {
    check(ip: string) {
      const now = Date.now();
      pruneStale(now);

      const existing = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? now;
        const retryAfterMs = Math.max(1000, windowMs - (now - oldest));
        hits.set(ip, existing);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.ceil(retryAfterMs / 1000),
        };
      }

      existing.push(now);
      hits.set(ip, existing);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.length),
        retryAfterSec: 0,
      };
    },
    reset() {
      hits.clear();
    },
  };
}

export function createDailyBudget(maxDaily = 500): DailyBudget {
  let currentDate = new Date().toISOString().slice(0, 10);
  let used = 0;

  function rollDayIfNeeded() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== currentDate) {
      currentDate = today;
      used = 0;
    }
  }

  return {
    consume() {
      rollDayIfNeeded();
      if (used >= maxDaily) {
        return { allowed: false, remaining: 0 };
      }
      used += 1;
      return { allowed: true, remaining: Math.max(0, maxDaily - used) };
    },
    remaining() {
      rollDayIfNeeded();
      return Math.max(0, maxDaily - used);
    },
    reset() {
      currentDate = new Date().toISOString().slice(0, 10);
      used = 0;
    },
  };
}
