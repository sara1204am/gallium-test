// Redis-backed cache for synchronously-generated report outputs (finding C-9).
// Keyed by (templateId, output, userId, params) — userId is part of the key
// because datasource resolution is row-level-security scoped, so two users with
// the same params can legitimately get different data and MUST NOT share a cache
// entry. A hit returns the existing GeneratedReport (its S3 object still exists)
// so we skip re-rendering. Hit/miss counters feed the queue monitor (C-7).
import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import { getReportSettings } from './settings/get-settings';

const HITS_KEY = 'rptc:stats:hits';
const MISSES_KEY = 'rptc:stats:misses';

export interface CachedReport {
  generatedReportId: string;
  hash: string | null;
}

/** Cache TTL (seconds) from the reports settings. 0 disables the cache. */
async function reportCacheTtl(): Promise<number> {
  return (await getReportSettings()).cacheTtlSeconds;
}

export async function reportCacheEnabled(): Promise<boolean> {
  return (await reportCacheTtl()) > 0;
}

export function reportCacheKey(parts: {
  templateId: string;
  output: string;
  userId: string;
  params: unknown;
}): string {
  const h = createHash('sha1')
    .update(JSON.stringify({ p: parts.params ?? {}, u: parts.userId }))
    .digest('hex')
    .slice(0, 16);
  return `rptc:${parts.templateId}:${parts.output}:${h}`;
}

/** Read a cached report. Records a hit on success, a miss otherwise. */
export async function readReportCache(redis: Redis, key: string): Promise<CachedReport | null> {
  if (!(await reportCacheEnabled())) return null;
  // Fully defensive: a down or misconfigured Redis must degrade to a cache miss,
  // never throw into the request path.
  try {
    const raw = await redis.get(key);
    if (raw) {
      void redis.incr(HITS_KEY).catch(() => {});
      return JSON.parse(raw) as CachedReport;
    }
    void redis.incr(MISSES_KEY).catch(() => {});
  } catch {
    // Redis unavailable / parse error — treat as a miss, fall through to regeneration.
  }
  return null;
}

/** Store a freshly generated report result under `key` for the configured TTL. */
export async function writeReportCache(redis: Redis, key: string, value: CachedReport): Promise<void> {
  const ttl = await reportCacheTtl();
  if (ttl <= 0) return;
  try {
    void redis.set(key, JSON.stringify(value), 'EX', ttl).catch(() => {});
  } catch {
    // Redis unavailable — caching is best-effort.
  }
}

/** Aggregate cache stats for the queue monitor. */
export async function getReportCacheStats(
  redis: Redis,
): Promise<{ hits: number; misses: number; hitRate: number }> {
  let hits = 0;
  let misses = 0;
  try {
    const [h, m] = await Promise.all([redis.get(HITS_KEY), redis.get(MISSES_KEY)]);
    hits = Number(h ?? 0);
    misses = Number(m ?? 0);
  } catch {
    /* Redis unavailable — report zeros. */
  }
  const total = hits + misses;
  return { hits, misses, hitRate: total > 0 ? Math.round((hits / total) * 1000) / 10 : 0 };
}
