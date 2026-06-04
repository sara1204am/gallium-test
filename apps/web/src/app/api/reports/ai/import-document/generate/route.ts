import { z } from 'zod';
import { type NextRequest, NextResponse } from 'next/server';
import { recognizedSpecSchema } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import { generateCanvasFromSpec, createTemplateFromSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    spec: recognizedSpecSchema,
    mode: z.enum(['replace', 'create']),
    templateName: z.string().min(1).max(120).optional(),
  })
  .strict();

// Exported for unit testing without the auth/CSRF wrapper.
export async function handleGenerate(
  { req, ctx }: { req: NextRequest | Request; ctx: RequestContext },
): Promise<NextResponse> {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  const { spec, mode, templateName } = parsed.data;
  try {
    const canvasState = generateCanvasFromSpec(spec);
    if (mode === 'create') {
      const { templateId } = await createTemplateFromSpec(ctx, canvasState, spec, templateName ?? 'Documento importado');
      return json({ canvasState, templateId });
    }
    return json({ canvasState });
  } catch (err) {
    if (err instanceof HttpError) {
      ctx.logger.warn({ err, code: err.code }, 'reports: template generate rejected');
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    ctx.logger.error({ err }, 'reports: template generate failed');
    return error(500, 'internal', process.env.NODE_ENV !== 'production' ? (err instanceof Error ? err.message : String(err)) : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx }) => handleGenerate({ req, ctx }), { csrf: true, roles: [] });
