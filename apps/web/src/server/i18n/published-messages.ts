/**
 * Server-side assembly of the runtime i18n catalog: the DB is the source of
 * truth (latest PUBLISHED version snapshot), the static `messages/<locale>.json`
 * is only a fallback. Both SSR (`src/i18n/request.ts`) and the client catalog
 * endpoint (`/api/i18n/catalog`) use these helpers so they stay identical.
 *
 * Resolution per locale: deep-merge the DB published catalog ON TOP of the
 * static JSON fallback (DB wins at the leaf; fallback-only keys are preserved).
 * Any failure (DB/Redis down, bootstrap not run, no published version) degrades
 * to the static fallback — i18n must never throw at request time.
 */
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { unflattenKeys, type NestedMessages } from '@/lib/utils/unflatten-keys';
import * as versionsRepo from '@/server/repositories/translations/versions.repo';

const CACHE_TTL_SECONDS = 300; // matches /api/i18n; cleared on publish via scanDelete('tm:published:*')

type FlatSnapshot = Record<string, Record<string, string>>;

/** Highest published version number (0 if none). Never throws. */
export async function getLatestPublishedVersion(): Promise<number> {
  try {
    return await versionsRepo.latestPublishedVersionNumber(prisma);
  } catch {
    return 0;
  }
}

/**
 * The DB's published catalog for one locale, nested + Redis-cached
 * (`tm:published:db:<locale>`). Returns `{}` so callers fall back to static JSON.
 */
export async function getPublishedCatalog(locale: string): Promise<NestedMessages> {
  const cacheKey = `tm:published:db:${locale}`;
  try {
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached) as NestedMessages;
      } catch {
        await redis.del(cacheKey); // corrupt entry — recompute
      }
    }

    const settings = await prisma.translation_module_settings.findUnique({
      where: { id: 'singleton' },
      select: { bootstrapCompleted: true },
    });
    if (!settings?.bootstrapCompleted) return {};

    const latest = await prisma.translation_version.findFirst({
      where: { status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
      select: { snapshotData: true },
    });
    const snapshot = (latest?.snapshotData as unknown as FlatSnapshot | null) ?? null;
    const flat = snapshot && typeof snapshot === 'object' ? snapshot[locale] : undefined;
    if (!flat) return {};

    const nested = unflattenKeys(flat);
    await redis.set(cacheKey, JSON.stringify(nested), 'EX', CACHE_TTL_SECONDS);
    return nested;
  } catch {
    return {};
  }
}

function isPlainObject(v: unknown): v is NestedMessages {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Deep-merge `override` (DB) onto `base` (static fallback). DB leaves win. */
export function mergeMessages(base: NestedMessages, override: NestedMessages): NestedMessages {
  const out: NestedMessages = { ...base };
  for (const [k, v] of Object.entries(override)) {
    const b = out[k];
    out[k] = isPlainObject(v) && isPlainObject(b) ? mergeMessages(b, v) : v;
  }
  return out;
}

/** The committed static catalog for a locale — the fallback base. */
async function loadFallback(locale: string): Promise<NestedMessages> {
  try {
    return (await import(`../../../messages/${locale}.json`)).default as NestedMessages;
  } catch {
    return {};
  }
}

/** Full runtime catalog for a locale: DB published merged over static fallback. */
export async function getRuntimeMessages(locale: string): Promise<NestedMessages> {
  const [fallback, db] = await Promise.all([loadFallback(locale), getPublishedCatalog(locale)]);
  return mergeMessages(fallback, db);
}
