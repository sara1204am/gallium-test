import { createHash } from 'node:crypto';
import type { Datasource } from '@ga10/shared';
import { redis } from '@/server/redis';
import { getReportSettings } from './settings/get-settings';

// Redis cache for RESOLVED datasource rows. The big win is repeated generation of
// the same report — above all broadcasting/subscriptions, which resolve identical
// data once per recipient. Keyed by (query-affecting datasource config + the
// user params for that datasource + userId for RLS). System vars (currentDate /
// reportId / …) are intentionally excluded from the key; staleness is bounded by
// the short TTL (the reports cache TTL; 0 disables). Shares the on/off switch with
// the report-output cache so an admin toggles both with `cacheTtlSeconds`.

// Don't cache very large result sets (avoid bloating Redis with multi-MB blobs).
const MAX_CACHE_BYTES = 1_000_000;

/** Deterministic JSON (object keys sorted) so equivalent configs hash the same. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(v as Record<string, unknown>).sort()) {
        out[key] = (v as Record<string, unknown>)[key];
      }
      return out;
    }
    return v;
  });
}

export function datasourceCacheKey(
  ds: Datasource,
  params: Record<string, unknown>,
  userId: string,
): string {
  // Only the fields that influence the resolved rows go into the signature.
  const sig = {
    t: ds.type,
    q: ds.queryKey,
    m: ds.model,
    w: ds.where,
    s: ds.select,
    o: ds.orderBy,
    k: ds.take,
    u: ds.url,
    g: ds.graphqlQuery,
    d: ds.data,
    x: ds.transformer,
  };
  const h = createHash('sha1').update(stableStringify({ sig, params, userId })).digest('hex').slice(0, 24);
  return `rptds:${ds.id}:${h}`;
}

async function cacheTtl(): Promise<number> {
  // Fail-safe: if settings/DB are unavailable, disable caching (resolve live).
  try {
    return (await getReportSettings()).cacheTtlSeconds;
  } catch {
    return 0;
  }
}

/** Read cached rows, or null on miss / disabled / Redis-not-ready. Never throws. */
export async function readDatasourceCache(key: string): Promise<unknown[] | null> {
  if (redis.status !== 'ready') return null; // skip before a connection exists (tests, startup)
  if ((await cacheTtl()) <= 0) return null;
  try {
    const raw = await redis.get(key);
    if (raw) return JSON.parse(raw) as unknown[];
  } catch {
    // Redis/parse error → treat as a miss.
  }
  return null;
}

/** Store rows for the configured TTL. Best-effort; never throws. */
export async function writeDatasourceCache(key: string, rows: unknown[]): Promise<void> {
  if (redis.status !== 'ready') return;
  const seconds = await cacheTtl();
  if (seconds <= 0) return;
  try {
    const payload = JSON.stringify(rows);
    if (payload.length > MAX_CACHE_BYTES) return;
    void redis.set(key, payload, 'EX', seconds).catch(() => {});
  } catch {
    // Serialization/Redis error — caching is best-effort.
  }
}
