import { type NextRequest, NextResponse } from 'next/server';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { getPublicReportDownload } from '@/server/services/report-generated.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public, token-based report download. The token is the report's SHA-256 hash
// (unique, unguessable) — same public-access model as /verify/[hash]. No auth:
// the recipient of an emailed report is not the requester, so an authenticated
// route can't serve them. Rate-limited per IP (brief §13).

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  );
}

export async function GET(req: NextRequest, routeCtx: { params: Promise<{ token: string }> }) {
  const { token } = await routeCtx.params;

  try {
    await consumeRateLimit(redis, { name: 'reports:download:public', points: 30, duration: 60 }, getClientIp(req));
  } catch {
    return new NextResponse('Too many requests', { status: 429 });
  }

  const file = await getPublicReportDownload(token);
  if (!file) {
    return new NextResponse('Not found', { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.body), {
    headers: {
      'Content-Type': file.contentType,
      'Content-Disposition': `attachment; filename="${file.filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
