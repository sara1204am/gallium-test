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
      // Browsers always revalidate so a save in the admin panel shows up on next
      // request. Edge caches keep a copy for 5 min to absorb traffic spikes.
      'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
