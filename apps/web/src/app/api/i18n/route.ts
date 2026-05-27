import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_TTL_SECONDS = 300; // 5min — short while invalidation is wired in later phases.

type FlatSnapshot = Record<string, Record<string, string>>;

function pickModuleSlice(
  snapshot: FlatSnapshot,
  lang: string,
  modulePrefix: string,
): Record<string, string> {
  const langMap = snapshot[lang];
  if (!langMap) return {};
  const out: Record<string, string> = {};
  const prefix = `${modulePrefix}.`;
  for (const [keyPath, value] of Object.entries(langMap)) {
    if (keyPath === modulePrefix) {
      // Edge case: top-level scalar key (rare).
      out[''] = value;
      continue;
    }
    if (keyPath.startsWith(prefix)) {
      out[keyPath.slice(prefix.length)] = value;
    }
  }
  return out;
}

// Public endpoint — no auth required. Returns key→value map for a module+lang.
// Callers (`useTranslations` / `getTranslations`) treat any HTTP failure as a
// signal to fall back to the static JSON shipped with the bundle, so an
// internal error here is non-fatal but must remain a 5xx.
export async function GET(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const search = req.nextUrl.searchParams;
    const module = search.get('module') ?? '';
    const lang = search.get('lang') ?? 'en';

    if (!module) {
      return NextResponse.json({ error: { code: 'missing_module' } }, { status: 400 });
    }

    const cacheKey = `tm:published:${lang}:${module}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      try {
        return json(JSON.parse(cached) as Record<string, string>);
      } catch {
        // Corrupt cache entry — drop and recompute.
        await redis.del(cacheKey);
      }
    }

    // Bootstrap gate: if module settings missing or bootstrap not yet run,
    // return empty so next-intl falls back to its static file load.
    const settings = await prisma.translation_module_settings.findUnique({
      where: { id: 'singleton' },
      select: { bootstrapCompleted: true },
    });
    if (!settings || !settings.bootstrapCompleted) {
      return json({});
    }

    const latest = await prisma.translation_version.findFirst({
      where: { status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
      select: { snapshotData: true },
    });
    if (!latest) {
      return json({});
    }

    const snapshot = latest.snapshotData as unknown as FlatSnapshot | null;
    if (!snapshot || typeof snapshot !== 'object') {
      return json({});
    }

    const slice = pickModuleSlice(snapshot, lang, module);
    await redis.set(cacheKey, JSON.stringify(slice), 'EX', CACHE_TTL_SECONDS);
    return json(slice);
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: { code: e.code } }, { status: e.status });
    ctx.logger.error({ err: e }, 'GET /api/i18n: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
