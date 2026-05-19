// Geocoding — converts a free-text address into `{ lat, lng }`.
//
// Provider switch via `GEOCODING_PROVIDER` env:
// - 'nominatim' → public OpenStreetMap service. Free, no API key, but 1 req/s
//   per IP per OSM policy. We cache successful results in Redis for 24h,
//   keyed by the normalised address; cache misses still respect the rate cap
//   informally (no concurrent caller in pre-MVP).
// - 'stub' (default) → deterministic coordinates derived from a hash of the
//   address. Used for tests, CI, and offline dev. NEVER use in production.
//
// Failures (network error, no result, malformed JSON) are returned as `null`
// — the caller treats geocoding as best-effort enrichment, not a hard
// dependency.
import crypto from 'node:crypto';
import type IORedis from 'ioredis';
import type { Logger } from 'pino';
import { env } from '../env';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  provider: 'nominatim' | 'stub';
}

export interface GeocodeContext {
  redis: IORedis;
  logger: Logger;
}

const CACHE_PREFIX = 'geocode:v1:';
const CACHE_TTL_SECONDS = 60 * 60 * 24; // 24h

function normalise(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, ' ');
}

function cacheKey(address: string): string {
  const h = crypto.createHash('sha256').update(normalise(address)).digest('hex').slice(0, 32);
  return `${CACHE_PREFIX}${h}`;
}

/**
 * Returns coordinates for `address`, or `null` if the address could not be
 * resolved. Never throws.
 */
export async function geocode(
  ctx: GeocodeContext,
  address: string,
): Promise<GeocodeResult | null> {
  const clean = normalise(address);
  if (clean.length < 3) return null;

  // 1. Cache lookup.
  const key = cacheKey(clean);
  try {
    const cached = await ctx.redis.get(key);
    if (cached) {
      const parsed = JSON.parse(cached) as GeocodeResult;
      return parsed;
    }
  } catch (e) {
    ctx.logger.warn({ err: e, key }, 'geocode: redis read failed; falling through to provider');
  }

  // 2. Provider lookup.
  const result =
    env.GEOCODING_PROVIDER === 'nominatim'
      ? await geocodeNominatim(ctx, clean)
      : geocodeStub(clean);

  // 3. Cache successful results only — we DO want to retry on transient
  //    network failures or temporary "no result" responses.
  if (result) {
    try {
      await ctx.redis.set(key, JSON.stringify(result), 'EX', CACHE_TTL_SECONDS);
    } catch (e) {
      ctx.logger.warn({ err: e, key }, 'geocode: redis write failed; result still returned');
    }
  }

  return result;
}

/**
 * Stub geocoder for tests and offline dev. Returns deterministic `{ lat, lng }`
 * derived from the SHA-256 of the address, mapped into the valid ranges
 * (lat: -85..85 to avoid polar singularities; lng: -180..180).
 */
function geocodeStub(address: string): GeocodeResult {
  const h = crypto.createHash('sha256').update(address).digest();
  // Two 4-byte unsigned ints from the digest.
  const a = h.readUInt32BE(0);
  const b = h.readUInt32BE(4);
  const lat = ((a / 0xffffffff) * 170) - 85; // -85..85
  const lng = ((b / 0xffffffff) * 360) - 180; // -180..180
  return {
    latitude: Math.round(lat * 1e6) / 1e6,
    longitude: Math.round(lng * 1e6) / 1e6,
    provider: 'stub',
  };
}

interface NominatimRow {
  lat: string;
  lon: string;
}

async function geocodeNominatim(
  ctx: GeocodeContext,
  address: string,
): Promise<GeocodeResult | null> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', address);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '1');
  url.searchParams.set('addressdetails', '0');

  // 5 second hard timeout — geocoding is best-effort and must not stall a
  // create/update request.
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 5000);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': env.GEOCODING_USER_AGENT,
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
      signal: ac.signal,
    });

    if (!res.ok) {
      ctx.logger.info({ status: res.status, address }, 'geocode: nominatim non-OK response');
      return null;
    }

    const rows = (await res.json()) as NominatimRow[];
    const row = rows[0];
    if (!row) return null;

    const lat = Number.parseFloat(row.lat);
    const lng = Number.parseFloat(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return { latitude: lat, longitude: lng, provider: 'nominatim' };
  } catch (e) {
    // Network errors, JSON parse errors, abort → null. Never bubble up.
    ctx.logger.info({ err: e, address }, 'geocode: nominatim call failed');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
