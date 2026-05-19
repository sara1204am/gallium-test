// GET /api/library/ql/[slug]/download
//
// Public (no auth) endpoint that returns a short-lived presigned MinIO URL for
// a library item reached via its QuickLink token.
//
// Security gates (in order):
//   1. IP rate-limit  — 60 req/min/IP (shared with the QuickLink page limiter)
//   2. Token lookup   — findItemByQuickLink enforces status=published + softDelete=false
//   3. Virus scan     — INFECTED items are rejected with 403
//   4. File check     — non-file items (link/embed) return 400
//
// The client is redirected to the presigned MinIO URL (302). The URL has a
// 300-second TTL — enough to start the download, too short to re-share.
import { NextResponse, type NextRequest } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { checkQuickLinkRate } from '@/server/auth/rate-limit';
import { getPublicDownloadUrl } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const ip = extractIp(req);
  const ctx = buildContext({ ip });
  try {
    await checkQuickLinkRate(ip);
    const { slug } = await params;
    const { url, filename } = await getPublicDownloadUrl(ctx, slug);
    // Redirect to the MinIO presigned URL. The Content-Disposition header on
    // the MinIO response will carry the filename; we also add it here for
    // proxies that surface headers from the redirect origin.
    return NextResponse.redirect(url, {
      status: 302,
      headers: {
        'x-filename': filename,
        // Prevent caching — each redirect carries a fresh presigned URL.
        'cache-control': 'no-store',
      },
    });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/library/ql/[slug]/download');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
