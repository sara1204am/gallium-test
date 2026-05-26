// Form Engine — async AI ingest service (Phase 8b producer side).
//
// Thin wrapper that runs the non-AI analyze pre-flight (`getAnalyzableForm`)
// and enqueues the corresponding BullMQ job. The heavy work (document → schema,
// schema translation) runs in apps/worker; this service only validates state
// and produces the job. Progress flows back to the Workbench over the
// `form-engine:analyze:*` / `form-engine:translate:*` WS events.
//
// Capability gating (`ai.form-builder-nl`) + Casbin (`form-engine`/author) are
// enforced at the Route Handler before these fns are reached — same split the
// synchronous AI surfaces use (Phase 8a).
import type { RequestContext } from '../../http/context';
import { HttpError, ValidationError } from '../../http/errors';
import { findProjectById } from '../../repositories/form-engine/project.repository';
import { formEngineAnalyzeQueue } from '../../queues/form-engine-analyze.queue';
import { formEngineTranslateQueue } from '../../queues/form-engine-translate.queue';
import { getAnalyzableForm } from './authoring.service';

/** Resolve the acting user id; the ingest jobs target `user:<id>` for WS. */
function requireUserId(ctx: RequestContext): string {
  const userId = ctx.user?.id;
  if (!userId) throw new ValidationError('no_authenticated_user');
  return userId;
}

/**
 * Enqueue the analyze job for a workbench form. Runs the non-AI pre-flight
 * first (file present, not already analyzing, project languages resolved), then
 * produces the job. Returns the BullMQ job id (or null when the queue rejected).
 */
export async function enqueueAnalyze(
  ctx: RequestContext,
  workbenchFormId: string,
): Promise<{ jobId: string | null; workbenchFormId: string }> {
  const userId = requireUserId(ctx);

  // `getAnalyzableForm` throws typed HttpErrors (NotFound / Conflict) plus a
  // plain Error with `statusCode: 422` for the "no file uploaded" case — map
  // that one to a typed 422 so the route returns a clean response (not a 500).
  let preflight: Awaited<ReturnType<typeof getAnalyzableForm>>;
  try {
    preflight = await getAnalyzableForm(ctx, workbenchFormId);
  } catch (err) {
    if (
      err instanceof Error &&
      !(err instanceof HttpError) &&
      (err as { statusCode?: number }).statusCode === 422
    ) {
      throw new HttpError(422, 'no_file_uploaded');
    }
    throw err;
  }

  const job = await formEngineAnalyzeQueue.add('analyze', {
    fileKey: preflight.fileKey,
    fileName: preflight.fileName,
    fileMime: preflight.fileType,
    workbenchFormId: preflight.id,
    projectLanguages: preflight.projectLanguages,
    defaultLanguage: preflight.defaultLanguage,
    userId,
    requestId: ctx.requestId,
  });

  ctx.logger.info(
    { jobId: job.id, workbenchFormId, fileKey: preflight.fileKey },
    'form-engine: analyze job enqueued',
  );
  return { jobId: job.id ?? null, workbenchFormId };
}

/**
 * Enqueue the schema-translation job for a workbench form. Resolves the source
 * language from the project default when not supplied, defaults the target set
 * to the remaining project languages, and produces the job.
 */
export async function enqueueTranslate(
  ctx: RequestContext,
  input: {
    workbenchFormId: string;
    targetLanguages?: string[];
    sourceLanguage?: string;
    formContext?: string;
  },
): Promise<{ jobId: string | null; workbenchFormId: string; targetLanguages: string[] }> {
  const userId = requireUserId(ctx);

  const form = await ctx.prisma.fe_workbench_form.findUnique({
    where: { id: input.workbenchFormId },
    select: { id: true, projectId: true, title: true },
  });
  if (!form) throw new ValidationError('form_not_found');

  const project = await findProjectById(ctx.prisma, form.projectId);
  const projectLanguages = project?.languages ?? ['en'];
  const sourceLanguage = input.sourceLanguage ?? project?.defaultLanguage ?? 'en';
  const targetLanguages =
    input.targetLanguages && input.targetLanguages.length > 0
      ? input.targetLanguages
      : projectLanguages.filter((l) => l !== sourceLanguage);

  if (targetLanguages.length === 0) {
    throw new ValidationError('no_target_languages');
  }

  const job = await formEngineTranslateQueue.add('translate', {
    workbenchFormId: form.id,
    targetLanguages,
    sourceLanguage,
    formContext: input.formContext ?? form.title,
    userId,
    requestId: ctx.requestId,
  });

  ctx.logger.info(
    { jobId: job.id, workbenchFormId: form.id, targetLanguages },
    'form-engine: translate job enqueued',
  );
  return { jobId: job.id ?? null, workbenchFormId: form.id, targetLanguages };
}
