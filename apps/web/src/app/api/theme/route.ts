import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { json } from '@/server/http/response';
import { getAllSystemSettings } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const settings = await getAllSystemSettings(ctx);
    const res = json(settings.themes);
    res.headers.set('cache-control', 'public, s-maxage=60');
    return res;
  } catch {
    ctx.logger.error('GET /api/theme: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
