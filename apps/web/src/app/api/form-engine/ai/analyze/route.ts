/**
 * POST /api/form-engine/ai/analyze
 *
 * P-FE-1 — Enqueues the heavy AI document→schema job for a workbench form.
 * The form's source document must already be uploaded to MinIO (via FE-2's
 * POST /api/form-engine/files). This handler validates the request, marks
 * the form as 'analyzing', and enqueues the worker job.
 *
 * The job result arrives over the WebSocket channel `user:<userId>` as the
 * event `form-engine:analyze:done` (or `:error` on failure).
 *
 * Casbin: form-engine / author
 * FE-2 owns the surrounding form-engine API; this file is FE-7's territory.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';
import { verifyCsrf } from '@/server/auth/csrf';
import { formEngineAnalyzeQueue } from '@/server/queues/form-engine-analyze.queue';
import { getAnalyzableForm } from '@/server/services/form-engine/authoring.service';
import { env } from '@/server/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  /** ID of the FormEngineWorkbenchForm to analyze. */
  workbenchFormId: z.string().min(1).max(100),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx, claims } = auth;

  try {
    verifyCsrf(req);

    if (!env.QUEUE_FORM_ENGINE_ANALYZE_ENABLED) {
      return NextResponse.json({ error: { code: 'feature_disabled' } }, { status: 503 });
    }

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const { workbenchFormId } = bodySchema.parse(raw);

    // Validate that the form exists, has a file, and is not already analyzing.
    // Also resolves project language settings for the queue job.
    let form: Awaited<ReturnType<typeof getAnalyzableForm>>;
    try {
      form = await getAnalyzableForm(ctx, workbenchFormId);
    } catch (e) {
      if (e instanceof Error && (e as { statusCode?: number }).statusCode === 422) {
        return NextResponse.json({ error: { code: 'no_file_uploaded' } }, { status: 422 });
      }
      throw e;
    }

    const job = await formEngineAnalyzeQueue.add(
      'analyze',
      {
        fileKey: form.fileKey,
        fileName: form.fileName,
        fileMime: form.fileType,
        workbenchFormId,
        projectLanguages: form.projectLanguages,
        defaultLanguage: form.defaultLanguage,
        userId: claims.sub,
        requestId: req.headers.get('x-request-id') ?? undefined,
      },
      {
        jobId: `fe-analyze-${workbenchFormId}`,
        // Deduplicate: if an analysis job is already queued for this form, skip.
        // BullMQ's jobId deduplication handles this.
      },
    );

    return json({ jobId: job.id, workbenchFormId });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/analyze');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
