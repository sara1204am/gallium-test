import { type NextRequest, NextResponse } from 'next/server';
import { UnauthorizedError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { renderV1Report } from '@/server/services/report-v1-api.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractApiKey(req: NextRequest): string {
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization');
  if (!header) throw new UnauthorizedError('missing_api_key');
  return header.startsWith('Bearer ') ? header.slice(7) : header;
}

export async function GET(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await routeCtx.params;
    const fullKey = extractApiKey(req);

    // Parse flat query params — passed to every datasource
    const flatParams: Record<string, unknown> = {};
    req.nextUrl.searchParams.forEach((val, key) => { flatParams[key] = val; });

    const result = await renderV1Report(fullKey, slug, flatParams);

    if (result.kind === 'pdf') {
      return new NextResponse(new Uint8Array(result.buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${result.slug}.pdf"`,
          'X-Report-Id': result.reportId,
          'X-Report-Hash': result.hash,
        },
      });
    }

    return NextResponse.json(
      { jobId: result.jobId, generatedReportId: result.generatedReportId, engine: 'backend' },
      { status: 202 },
    );
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function POST(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  return GET(req, routeCtx);
}
