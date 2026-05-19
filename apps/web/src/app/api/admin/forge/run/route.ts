// POST /api/admin/forge/run — SSE stream of the 4-stage pipeline.
//
// Casbin gate: `forge:run`. The body is the brief text (one JSON field so
// the schema-validation step doesn't blow up on multi-MB PDFs converted to
// text upstream).
//
// SSE wire format: `event: <name>\ndata: <json>\n\n`. The admin client
// subscribes via fetch + ReadableStream (EventSource only supports GET).
//
// We don't use the `withAuth` wrapper here because it forces a NextResponse
// return shape; SSE needs a plain Response wrapping a ReadableStream.
// Auth + CSRF are inlined.
import { type NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp } from '@/server/http/context';
import { fromHttpError } from '@/server/http/response';
import {
  ForbiddenError,
  HttpError,
  UnauthorizedError,
  ValidationError,
} from '@/server/http/errors';
import { requireAuth } from '@/server/http/with-auth';
import { verifyCsrf } from '@/server/auth/csrf';
import { enforce as aclEnforce } from '@/server/auth/acl';
import { uuidv7 } from '@/lib/sync/uuidv7';
import { runForge } from '@/server/services/forge/orchestrator';
import type { ForgeStageEvent } from '@/server/services/forge/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ctx = buildContext({ ip: extractIp(req) });
  let claims: Awaited<ReturnType<typeof requireAuth>>;
  try {
    claims = await requireAuth(req);
    ctx.user = { id: claims.sub, email: claims.email, roles: claims.roles, officeIds: claims.officeIds };
    verifyCsrf(req);
    if (!(await aclEnforce(claims.roles, 'forge', 'run'))) {
      throw new ForbiddenError('forge_run_denied');
    }
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof UnauthorizedError) return fromHttpError(e);
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'forge.run: auth failure');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }

  const body = (await req.json().catch(() => null)) as { briefText?: string } | null;
  const briefText = body?.briefText;
  if (typeof briefText !== 'string' || briefText.trim().length < 30) {
    return fromHttpError(new ValidationError('forge_brief_too_short'));
  }

  const runId = uuidv7();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ForgeStageEvent) => {
        const line = `event: stage\ndata: ${JSON.stringify(event)}\n\n`;
        controller.enqueue(encoder.encode(line));
      };
      try {
        const outcome = await runForge(ctx, { briefText, runId, authorId: claims.sub }, { emitter: send });
        controller.enqueue(
          encoder.encode(`event: done\ndata: ${JSON.stringify({ runId, outcome })}\n\n`),
        );
      } catch (err) {
        ctx.logger.error({ err, runId }, 'forge.run: unhandled');
        controller.enqueue(
          encoder.encode(`event: done\ndata: ${JSON.stringify({ runId, errors: ['unhandled'] })}\n\n`),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
