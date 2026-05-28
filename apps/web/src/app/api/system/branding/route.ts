import { NextResponse } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { getSystemBranding } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<NextResponse> {
  const ctx = buildContext({ ip: extractIp(req as never) });
  const branding = await getSystemBranding(ctx);
  return NextResponse.json(branding, {
    headers: {
      'Cache-Control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=600',
    },
  });
}
