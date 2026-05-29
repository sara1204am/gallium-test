import { NextResponse } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { getAllSystemSettings } from '@/server/services/system-settings.service';
import { autoDarkColors } from '@/lib/theme-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<NextResponse> {
  const ctx = buildContext({ ip: extractIp(req as never) });
  const settings = await getAllSystemSettings(ctx);
  return NextResponse.json(
    {
      defaultId: settings.themes.defaultId,
      mode: settings.themes.mode,
      customLight: settings.themes.customColors,
      customDark: autoDarkColors(settings.themes.customColors),
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=600',
      },
    },
  );
}
