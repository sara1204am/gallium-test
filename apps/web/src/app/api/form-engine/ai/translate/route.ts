/**
 * POST /api/form-engine/ai/translate
 *
 * P-FE-2 — Enqueues the heavy schema-translation job for a workbench form.
 * The form must already be analyzed (status='ready' or 'approved') before
 * translation is triggered.
 *
 * Casbin: form-engine / author
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';
import { verifyCsrf } from '@/server/auth/csrf';
import { formEngineTranslateQueue } from '@/server/queues/form-engine-translate.queue';
import { prisma } from '@/server/prisma';
import { env } from '@/server/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  workbenchFormId: z.string().min(1).max(100),
  targetLanguages: z.array(z.string().min(2).max(10)).min(1).max(20),
  sourceLanguage: z.string().min(2).max(10).default('en'),
  formContext: z.string().max(200).optional(),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { claims } = auth;

  try {
    verifyCsrf(req);

    if (!env.QUEUE_FORM_ENGINE_TRANSLATE_ENABLED) {
      return NextResponse.json({ error: { code: 'feature_disabled' } }, { status: 503 });
    }

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const body = bodySchema.parse(raw);

    const form = await prisma.form_engine_workbench_form.findUnique({
      where: { id: body.workbenchFormId },
      select: { id: true, status: true },
    });
    if (!form) return NextResponse.json({ error: { code: 'form_not_found' } }, { status: 404 });
    if (form.status === 'analyzing') {
      return NextResponse.json({ error: { code: 'form_still_analyzing' } }, { status: 409 });
    }

    const job = await formEngineTranslateQueue.add(
      'translate',
      {
        workbenchFormId: body.workbenchFormId,
        targetLanguages: body.targetLanguages,
        sourceLanguage: body.sourceLanguage,
        formContext: body.formContext,
        userId: claims.sub,
        requestId: req.headers.get('x-request-id') ?? undefined,
      },
    );

    return json({ jobId: job.id, workbenchFormId: body.workbenchFormId });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    console.error('POST /api/form-engine/ai/translate', e);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
