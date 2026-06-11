/**
 * GET /api/i18n/catalog?lang=<locale> — the full runtime i18n catalog for a
 * locale (DB published merged over the static JSON fallback) plus the current
 * published `version` number.
 *
 * Public (like /api/i18n). The client fetches this, stores `{version, messages}`
 * in IndexedDB (Dexie), and re-fetches when the published version changes.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { json } from '@/server/http/response';
import { getRuntimeMessages, getLatestPublishedVersion } from '@/server/i18n/published-messages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'];

export async function GET(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const lang = req.nextUrl.searchParams.get('lang') ?? 'en';
    if (!LOCALES.includes(lang)) {
      return NextResponse.json({ error: { code: 'invalid_lang' } }, { status: 400 });
    }
    const [version, messages] = await Promise.all([
      getLatestPublishedVersion(),
      getRuntimeMessages(lang),
    ]);
    return json({ version, messages });
  } catch (e) {
    ctx.logger.error({ err: e }, 'GET /api/i18n/catalog: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
