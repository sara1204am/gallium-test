import { type NextRequest, NextResponse } from 'next/server';
import { UnauthorizedError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { getV1TemplateMeta } from '@/server/services/report-template.service';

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
    const meta = await getV1TemplateMeta(fullKey, slug);
    return NextResponse.json(meta);
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
