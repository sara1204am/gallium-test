import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { UnauthorizedError, ValidationError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { enqueueV1Report } from '@/server/services/report-v1-api.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractApiKey(req: NextRequest): string {
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization');
  if (!header) throw new UnauthorizedError('missing_api_key');
  return header.startsWith('Bearer ') ? header.slice(7) : header;
}

const bodySchema = z.object({
  params: z.record(z.unknown()).default({}),
  output: z.enum(['pdf', 'docx']).default('pdf'),
}).strict();

export async function POST(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await routeCtx.params;
    const fullKey = extractApiKey(req);

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch (e) {
      if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
      throw e;
    }

    const { jobId, generatedReportId } = await enqueueV1Report(fullKey, slug, body.params, body.output);

    return NextResponse.json({ jobId, generatedReportId }, { status: 202 });
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
