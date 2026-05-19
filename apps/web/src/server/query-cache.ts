// QueryCache — Redis-backed TTL cache for read-heavy service calls.
// Keys are namespaced: qc:{model}:{sha1(params)[0:16]}
// Invalidation scans all qc:{model}:* keys — safe via SCAN, never KEYS.
import { createHash } from 'node:crypto';
import type IORedis from 'ioredis';

export const QC_TTL = {
  catalog: 600,      // 10 min — rarely mutated
  office: 300,       // 5 min
  beneficiary: 30,   // 30 s — mutated frequently by ops team
  translation: 120,  // 2 min
  report: 60,        // 1 min
} as const satisfies Record<string, number>;

export class QueryCache {
  constructor(private readonly redis: IORedis) {}

  key(model: string, params: unknown): string {
    const hash = createHash('sha1').update(JSON.stringify(params)).digest('hex').slice(0, 16);
    return `qc:${model}:${hash}`;
  }

  async wrap<T>(cacheKey: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
    try {
      const raw = await this.redis.get(cacheKey);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {
      // Redis down or stale parse error — fall through to DB
    }
    const result = await fn();
    // Fire-and-forget: a failed SET must never block the response
    this.redis.set(cacheKey, JSON.stringify(result), 'EX', ttlSec).catch(() => {});
    return result;
  }

  async invalidate(model: string): Promise<void> {
    const pattern = `qc:${model}:*`;
    let cursor = '0';
    do {
      const [next, keys] = await this.redis
        .scan(cursor, 'MATCH', pattern, 'COUNT', '200')
        .catch((): [string, string[]] => ['0', []]);
      cursor = next;
      if (keys.length > 0) await this.redis.del(...keys).catch(() => {});
    } while (cursor !== '0');
  }
}
