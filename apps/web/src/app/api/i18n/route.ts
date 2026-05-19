import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { getModuleMapService } from '@/server/services/translation.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public endpoint — no auth required. Returns key→value map for a module+lang.
// Callers (useTranslation hook) fall back to static JSON if this fails.
export async function GET(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const search = req.nextUrl.searchParams;
    const module = search.get('module') ?? '';
    const lang = search.get('lang') ?? 'en';

    if (!module) {
      return NextResponse.json({ error: { code: 'missing_module' } }, { status: 400 });
    }

    const map = await getModuleMapService(ctx, module, lang);
    return json(map);
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: { code: e.code } }, { status: e.status });
    ctx.logger.error({ err: e }, 'GET /api/i18n: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
