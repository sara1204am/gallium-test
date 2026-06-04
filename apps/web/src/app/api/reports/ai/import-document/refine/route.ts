import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import { recognizedSpecSchema } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import { refineSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  spec: recognizedSpecSchema,
  instruction: z.string().min(1).max(2000),
}).strict();

// Exported for unit testing without the auth/CSRF wrapper.
export async function handleRefine(
  { req, ctx }: { req: NextRequest | Request; ctx: RequestContext },
): Promise<NextResponse> {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
  try {
    const spec = await refineSpec(ctx, parsed.data.spec, parsed.data.instruction);
    return json({ spec });
  } catch (err) {
    if (err instanceof HttpError) {
      ctx.logger.warn({ err, code: err.code }, 'reports: refine rejected');
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    ctx.logger.error({ err }, 'reports: refine failed');
    const msg = err instanceof Error ? err.message : 'refine_failed';
    return error(502, 'refine_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:import', points: 10, duration: 3600 }, claims.sub);
  return handleRefine({ req, ctx });
}, { csrf: true, roles: [] });
