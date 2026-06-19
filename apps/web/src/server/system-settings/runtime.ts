// Runtime settings reader (D3) — the shared enabler for settings that must be
// read on the SERVER per request (upload/search/cache/token limits, etc.),
// rather than only rendered in the admin UI.
//
// It reads the SAME Redis key the admin write path invalidates
// (`system:settings:v1`, see `constants.ts` + `system-settings.service.ts`) so
// there is exactly ONE cache — never a 2nd layer that could diverge for up to
// the TTL. Every getter falls back to a code default supplied by the caller
// (D8), so a missing row == current behavior (fail-safe). If Redis/DB are both
// unreachable it resolves to defaults too.
import type { RequestContext } from '../http/context';
import { findAllSettings } from '../repositories/system-setting.repository';
import { redis } from '../redis';
import {
  REDIS_CACHE_KEY,
  REDIS_CACHE_TTL_SECONDS,
  RUNTIME_DEFAULTS,
  type RuntimeSettingKey,
} from './constants';

/** Raw key→value map as stored in `system_setting` (and cached in Redis). */
export type RawSettings = Record<string, unknown>;

/**
 * Load the raw settings map from the shared cache, falling back to Postgres and
 * repopulating the cache. Shared by the UI read path (`getAllSystemSettings`)
 * and the runtime reader so both observe the same snapshot + invalidation.
 */
export async function loadRawSettings(ctx: RequestContext): Promise<RawSettings> {
  // During `next build` neither Redis nor Postgres is reachable while
  // prerendering — skip the round-trip and let callers use their defaults.
  if (process.env.NEXT_PHASE === 'phase-production-build') return {};
  const cached = await redis.get(REDIS_CACHE_KEY).catch(() => null);
  if (cached) {
    try {
      return JSON.parse(cached) as RawSettings;
    } catch {
      /* corrupt cache entry — fall through to DB */
    }
  }
  // Fail-safe (D3): if Postgres is unreachable, resolve to an empty map so every
  // consumer falls back to its code default rather than throwing.
  try {
    const raw = (await findAllSettings(ctx.prisma)) as RawSettings;
    await redis
      .set(REDIS_CACHE_KEY, JSON.stringify(raw), 'EX', REDIS_CACHE_TTL_SECONDS)
      .catch(() => null);
    return raw;
  } catch {
    return {};
  }
}

/** A typed accessor over a loaded settings snapshot. */
export interface RuntimeSettings {
  /** The raw snapshot (for callers that need several keys at once). */
  raw: RawSettings;
  /**
   * Read one setting, coercing a missing/null row to `fallback` (D8). The
   * fallback's type drives the return type — pass the current code constant so
   * an absent setting reproduces today's behavior.
   */
  get<T>(key: string, fallback: T): T;
}

/**
 * Build a {@link RuntimeSettings} reader for the current request. One Redis read
 * (or DB fallback) per call; callers should fetch once and read many keys.
 */
export async function getRuntimeSettings(ctx: RequestContext): Promise<RuntimeSettings> {
  const raw = await loadRawSettings(ctx);
  return {
    raw,
    get<T>(key: string, fallback: T): T {
      const v = raw[key];
      return v === undefined || v === null ? fallback : (v as T);
    },
  };
}

/**
 * Read one runtime setting from an already-loaded snapshot, falling back to its
 * canonical code default (D8). The default's type drives the return type.
 */
export function runtimeValue<K extends RuntimeSettingKey>(
  raw: RawSettings,
  key: K,
): (typeof RUNTIME_DEFAULTS)[K] {
  const v = raw[key];
  return (v === undefined || v === null ? RUNTIME_DEFAULTS[key] : v) as (typeof RUNTIME_DEFAULTS)[K];
}

/**
 * Convenience for a consumer that needs a single runtime setting: loads the
 * shared snapshot and returns the value (or its code default). One Redis read.
 */
export async function getRuntimeValue<K extends RuntimeSettingKey>(
  ctx: RequestContext,
  key: K,
): Promise<(typeof RUNTIME_DEFAULTS)[K]> {
  const raw = await loadRawSettings(ctx);
  return runtimeValue(raw, key);
}
