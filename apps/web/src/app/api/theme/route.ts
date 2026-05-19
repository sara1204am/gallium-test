import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { json } from '@/server/http/response';
import { getEffectiveTheme } from '@/server/services/theme.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const officeId = req.nextUrl.searchParams.get('officeId') ?? null;
    const theme = await getEffectiveTheme(ctx, officeId);
    const res = json(theme);
    res.headers.set('cache-control', 'public, s-maxage=60');
    return res;
  } catch {
    ctx.logger.error('GET /api/theme: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
