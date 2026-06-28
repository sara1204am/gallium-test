import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { checkReportDownloadRate } from '@/server/auth/rate-limit';
import { getReportDownload } from '@/server/services/report-generated.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(async ({ params, claims }) => {
  const { jobId } = await params;

  // Cap bulk download/exfiltration per user (throws RateLimitError → 429).
  await checkReportDownloadRate(claims.sub);

  const result = await getReportDownload(jobId, { userId: claims.sub, roles: claims.roles });
  if (!result.ready) {
    return json({ error: 'Report is not ready', status: result.status }, 409);
  }

  // Stream the file THROUGH the app with an attachment disposition, so a plain
  // link / window.open downloads it directly (no JSON, no presigned URL). This
  // also removes the dependency on the object store being reachable from the
  // user's browser (the presigned URL pointed at the internal MinIO endpoint).
  return new NextResponse(new Uint8Array(result.body), {
    headers: {
      'Content-Type': result.contentType,
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}, { csrf: false });
