// Redis cache for the quick-search GET (Phase 3).
//
// ⚠️ CRITICAL 1 — the key MUST encode the caller's effective authorization, or
// a scoped user could be served an admin's cached results. We key by the sorted
// roles + direct office ids (the office allowlist is a deterministic expansion
// of those), plus the requested entity types and the term. Best-effort and
// never throws: any Redis hiccup degrades to a live query.

import { createHash } from 'node:crypto';
import { redis } from '@/server/redis';

const PREFIX = 'search:v1';
// Short TTL — a typeahead tolerates slightly stale results, and it bounds how
// long a just-changed permission/scope keeps serving old data.
const TTL_SECONDS = 45;

export function searchCacheKey(parts: {
  roles: string[];
  officeIds: string[];
  types: string[];
  term: string;
}): string {
  const sig = {
    r: [...parts.roles].sort(),
    o: [...parts.officeIds].sort(),
    t: [...parts.types].sort(),
    q: parts.term.toLowerCase(),
  };
  const h = createHash('sha1').update(JSON.stringify(sig)).digest('hex').slice(0, 24);
  return `${PREFIX}:${h}`;
}

export async function readSearchCache<T>(key: string): Promise<T | null> {
  if (redis.status !== 'ready') return null;
  try {
    const raw = await redis.get(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Treat any Redis/parse error as a miss.
  }
  return null;
}

export async function writeSearchCache(
  key: string,
  value: unknown,
  ttlSec: number = TTL_SECONDS,
): Promise<void> {
  if (redis.status !== 'ready') return;
  try {
    void redis.set(key, JSON.stringify(value), 'EX', ttlSec).catch(() => {});
  } catch {
    // Best-effort.
  }
}
