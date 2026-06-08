import { NextResponse } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { getSystemLoginConfig } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<NextResponse> {
  const ctx = buildContext({ ip: extractIp(req as never) });
  const login = await getSystemLoginConfig(ctx);
  return NextResponse.json(login, {
    headers: {
      'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
