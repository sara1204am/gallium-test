import { z } from 'zod';
import { createHash } from 'node:crypto';
import { translateCanvasLabels, ROLES } from '@ga10/shared';
import type { CanvasState, ParameterDef } from '@ga10/shared';
import type { AccessClaims } from '@/server/auth/jwt';
import { NotFoundError, ValidationError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { selectEngine } from '@/server/reports/engine/engine-selector';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { generateDocx } from '@/server/reports/engine/docx-engine';
import { resolveTemplateData } from '@/server/reports/resolve-template-data';
import { loadGenerationSource } from '@/server/reports/load-generation-source';
import { resolveCanvasForRender } from '@/server/reports/engine/resolve-canvas';
import { readReportCache, writeReportCache, reportCacheKey } from '@/server/reports/report-cache';
import { getReportSettings } from '@/server/reports/settings/get-settings';
import type { SystemContext } from '@/server/reports/formula/functions';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';
import { storage } from '@/server/storage/storage';
import { buildParamsValidator, coerceParams } from '@/server/reports/params-validator';
import { effectiveTemplateParameters } from '@/server/reports/template-parameters';
import { isParamsMap } from '@/server/reports/params-shape';

// Service layer for authenticated report generation. Encapsulates the full
// render pipeline — template resolution, param validation/coercion, output
// cache, datasource resolution, engine selection, render/queue, storage — so the
// route handler stays a thin controller (server-layer.md). Public (unauthorized)
// generation lives in `report-generate-public.service.ts` to keep that route's
// dependency surface free of the BullMQ queue.

export interface GenerateReportInput {
  templateId: string;
  params: Record<string, unknown>;
  output: 'pdf' | 'docx' | 'preview';
  engine: 'auto' | 'frontend' | 'backend';
  local: boolean;
  draft: boolean;
}

/**
 * Result of an authenticated generation. `ok:false` is the recoverable
 * render-failure path (HTTP 500 `generation_failed`); validation / not-found
 * surface as thrown typed errors mapped by `withAuth`.
 */
export type GenerateResult =
  | { ok: true; status: number; payload: unknown }
  | { ok: false; status: number; code: string; message?: string };

/**
 * Validate the incoming params against the template's declared ParameterDef[].
 * Accepts both a flat `{ key: val }` payload and a ParamsMap `{ dsId: { key: val } }`
 * (each slice is validated). Throws a ZodError on mismatch / unknown fields
 * (the validator is `.strict()`). An empty paramDefs accepts an empty object.
 */
function validateParams(paramDefs: ParameterDef[], params: Record<string, unknown>): void {
  const validator = buildParamsValidator(paramDefs);
  if (isParamsMap(params)) {
    for (const slice of Object.values(params)) {
      validator.parse(slice);
    }
  } else {
    validator.parse(params);
  }
}

export async function generateReport(claims: AccessClaims, input: GenerateReportInput): Promise<GenerateResult> {
  const { templateId, output, engine: requestedEngine } = input;

  // Published templates are generatable by anyone; a template's OWNER can also
  // generate their own drafts (e.g. a just-imported "<name> (copy)") on demand,
  // without having to publish it first. RLS on the resolved data is still scoped
  // to the caller below.
  const template = await prisma.reportTemplate.findFirst({
    where: { id: templateId, softDelete: false, OR: [{ isPublished: true }, { ownerId: claims.sub }] },
  });
  if (!template) throw new NotFoundError(`Template ${templateId}`);

  // Draft/publish decoupling: end users render the published version snapshot;
  // the OWNER may opt into the live draft (`draft:true`) to test unpublished edits.
  // Everything downstream (params, canvas, engine selection, flags) reads from
  // this resolved source instead of the template's live columns.
  const preferDraft = input.draft && template.ownerId === claims.sub;
  const src = await loadGenerationSource(prisma, template, preferDraft);

  // §22.2: validate incoming params against the template's declared parameters
  // BEFORE resolving any datasource. `parameters` is a Prisma Json column.
  // Effective params = parameters UNION each datasource's own `params`
  // (deriveTemplateParameters precedence), so a source whose `parameters` is
  // stale/empty still validates + coerces + resolves the params its datasources
  // declare. Static sources declare none, so nothing changes for them.
  const datasources = src.datasources;
  const paramDefs = effectiveTemplateParameters(datasources, src.parameters);
  try {
    validateParams(paramDefs, input.params);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  // Coerce the (string) param values to their declared types so `{{token}}`
  // interpolation in a datasource `where` yields values Prisma accepts (a number
  // param on an Int field must become a number, not the string "123").
  const typedParams: Record<string, unknown> = isParamsMap(input.params)
    ? Object.fromEntries(
        Object.entries(input.params).map(([dsId, slice]) => [
          dsId,
          coerceParams(paramDefs, slice as Record<string, unknown>),
        ]),
      )
    : coerceParams(paramDefs, input.params);

  // Output cache (C-9) — FAST PATH. An identical (template-version, params,
  // output, user) request that was rendered + stored within the TTL returns the
  // existing report with ZERO datasource resolution, canvas work or re-render.
  // Checked here — after param validation (cheap) but BEFORE resolving
  // datasources (the expensive step) — so a repeat generation short-circuits the
  // whole pipeline. Scoped to the resolved version (or 'draft') so a republish /
  // owner draft toggle never serves a stale snapshot. Local/preview are
  // ephemeral (inline bytes / not a stored object) and never served from cache.
  const requiresSignature = src.requiresSignature;
  const localMode = input.local && !requiresSignature;
  const cacheable = !localMode && output !== 'preview';
  const cacheKey = cacheable
    ? reportCacheKey({ templateId: `${templateId}@${src.templateVersionId ?? 'draft'}`, output, userId: claims.sub, params: input.params })
    : null;
  if (cacheKey) {
    const cached = await readReportCache(redis, cacheKey);
    if (cached) {
      return { ok: true, status: 200, payload: { generatedReportId: cached.generatedReportId, hash: cached.hash, engine: 'frontend', cached: true } };
    }
  }

  // Canvas comes from the resolved source (published snapshot for end users, draft
  // for an owner test) — see loadGenerationSource.
  const rawCanvas = src.canvasJson;

  // Normalise __ds__ → real datasource ID in stored canvas (AI placeholder never overwritten in DB)
  const firstDsId = datasources[0]?.id;
  function patchEl<T extends CanvasState['pages'][0]['elements'][0]>(el: T): T {
    if (firstDsId && (el.props?.datasourceId as string | undefined) === '__ds__') {
      return { ...el, props: { ...el.props, datasourceId: firstDsId } };
    }
    return el;
  }
  const canvas: CanvasState = firstDsId ? {
    ...rawCanvas,
    pages: rawCanvas.pages.map((p) => ({ ...p, elements: p.elements.map(patchEl) })),
    header: rawCanvas.header ? { ...rawCanvas.header, elements: rawCanvas.header.elements.map(patchEl) } : rawCanvas.header,
    footer: rawCanvas.footer ? { ...rawCanvas.footer, elements: rawCanvas.footer.elements.map(patchEl) } : rawCanvas.footer,
  } : rawCanvas;
  const pageCount = canvas.pages.length;

  // Resolve each datasource into real rows (RLS via the caller). Accepts both
  // flat params { key: val } and a ParamsMap { dsId: { key: val } }. System vars
  // (currentUser/currentDate) are injected so datasource `where` templates that
  // reference {{currentUser.id}} resolve (P1-5).
  const resolvedData = await resolveTemplateData(datasources, typedParams, claims.sub, {
    currentUser: { id: claims.sub, email: claims.email },
    currentDate: new Date(),
  });

  const hasComplexCharts = canvas.pages.some((p) => p.elements.some((e) => e.type === 'chart'));
  // Total resolved rows across all datasets. Exclude the `__ds__` alias added by
  // resolveTemplateData (it duplicates the first datasource's rows) to avoid double-counting.
  const dataRowCount = Object.entries(resolvedData).reduce(
    (sum, [dsId, rows]) => (dsId === '__ds__' ? sum : sum + rows.length),
    0,
  );

  const selectedEngine = selectEngine({
    requestedEngine,
    requiresSignature,
    hasComplexCharts,
    pageCount,
    dataRowCount,
  });

  const generatedReport = await prisma.generatedReport.create({
    data: {
      templateId,
      templateVersionId: src.templateVersionId,
      status: 'pending',
      params: input.params as never,
      output,
      engine: localMode ? 'frontend' : selectedEngine,
      requestedBy: claims.sub,
      isLocal: localMode,
    },
  });

  // Build the system context now that the report id exists, then bake formulas +
  // system tokens into a render-ready canvas consumed by BOTH engines (P1-5).
  // reportHash is intentionally omitted: a content hash is only known AFTER render
  // (chicken-and-egg), so verification keys off the stable reportId instead.
  const sys: SystemContext = {
    currentUser: { id: claims.sub, name: claims.email, email: claims.email, role: claims.roles[0] },
    currentDate: new Date(),
    reportId: generatedReport.id,
    verifyUrl: `${process.env.REPORT_VERIFY_BASE_URL ?? ''}/verify/${generatedReport.id}`,
  };
  const resolvedCanvas = await resolveCanvasForRender(canvas, { system: sys, data: resolvedData });

  // Resolve authored labels that are i18n keys against the GENERATOR's locale
  // (option (c): the message catalog of whoever triggers the generation — the
  // cookie/Accept-Language resolved by next-intl's request config). Normal text
  // and {{data tokens}} pass through unchanged. Applied to the render-ready
  // canvas so BOTH the synchronous frontend engines AND the backend worker
  // (which receives `renderCanvas` in the job below) emit translated labels.
  const renderCanvas = translateCanvasLabels(resolvedCanvas, await safeGetMessages());

  if (selectedEngine === 'frontend' || localMode) {
    try {
      let buffer: Buffer;
      let contentType: string;
      let ext: string;

      if (output === 'docx') {
        buffer = await generateDocx(renderCanvas, resolvedData);
        contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        ext = 'docx';
      } else {
        buffer = await generatePdfBuffer(renderCanvas, resolvedData);
        contentType = 'application/pdf';
        ext = 'pdf';
      }

      const hash = createHash('sha256').update(buffer).digest('hex');

      // Local: record an isLocal history row (no filePath) and return the bytes
      // inline so the client can show/download without server-side storage.
      if (localMode) {
        await prisma.generatedReport.update({
          where: { id: generatedReport.id },
          data: { status: 'done', filePath: null, fileSize: buffer.length, pageCount, hash },
        });
        return {
          ok: true,
          status: 200,
          payload: {
            generatedReportId: generatedReport.id,
            hash,
            engine: 'frontend',
            local: true,
            contentType,
            contentBase64: buffer.toString('base64'),
          },
        };
      }

      const s3Key = `reports/${generatedReport.id}.${ext}`;
      await storage.put(s3Key, buffer, contentType);

      await prisma.generatedReport.update({
        where: { id: generatedReport.id },
        data: { status: 'done', filePath: s3Key, fileSize: buffer.length, pageCount, hash },
      });

      // Cache the result so an identical request within the TTL skips rendering.
      if (cacheKey) await writeReportCache(redis, cacheKey, { generatedReportId: generatedReport.id, hash });

      return { ok: true, status: 200, payload: { generatedReportId: generatedReport.id, hash, engine: 'frontend' } };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await prisma.generatedReport.update({
        where: { id: generatedReport.id },
        data: { status: 'failed' },
      }).catch(() => undefined);
      return { ok: false, status: 500, code: 'generation_failed', message: msg };
    }
  }

  // Retry count comes from the editable reports settings (overrides the queue's
  // env-seeded default) so an admin can tune it without a redeploy.
  const { maxJobRetries } = await getReportSettings();
  const job = await reportGenerateQueue.add(
    'generate',
    {
      generatedReportId: generatedReport.id,
      templateId,
      resolvedData,
      output,
      engine: requestedEngine,
      userId: claims.sub,
      canvas: renderCanvas,
      // Sign to match the rendered version (snapshot or owner draft), not a since-edited draft.
      requiresSignature: src.requiresSignature,
      signatureReason: src.signatureReason,
      // Let the worker populate the output cache on completion (backend dedup):
      // an identical signed/chart/large report then returns instantly within the
      // TTL via the fast-path check above.
      cacheKey,
    },
    { attempts: maxJobRetries },
  );

  await prisma.generatedReport.update({
    where: { id: generatedReport.id },
    data: { jobId: job.id ?? null },
  });

  return { ok: true, status: 202, payload: { jobId: job.id, generatedReportId: generatedReport.id, engine: 'backend' } };
}

/**
 * Generation job status: the persisted GeneratedReport row joined with the live
 * BullMQ job state/progress. Throws if no report is tracking `jobId`.
 */
export async function getJobStatus(jobId: string, auth: { userId: string; roles: string[] }) {
  const report = await prisma.generatedReport.findFirst({
    where: { jobId },
    select: { id: true, status: true, hash: true, errorMessage: true, engine: true, requestedBy: true },
  });
  if (!report) throw new NotFoundError(`Job ${jobId}`);

  // IDOR guard (RPT-P1-001): scope to owner-or-admin like /download/[jobId]. The
  // `hash` returned below IS the public-download capability token, so a non-owner
  // must never reach it — fail with 403 before exposing any of the row. Both the
  // 'admin' role and the top role super_admin (ROLES.SUPER_ADMIN) get full access.
  const isAdmin = auth.roles.includes(ROLES.ADMIN) || auth.roles.includes(ROLES.SUPER_ADMIN);
  if (!isAdmin && report.requestedBy !== auth.userId) {
    throw new ForbiddenError('not_your_report');
  }

  // Also check the actual BullMQ job state for live progress
  const job = await reportGenerateQueue.getJob(jobId);
  const jobState = job ? await job.getState() : null;
  const progress = job?.progress;

  return {
    jobId,
    generatedReportId: report.id,
    status: report.status,
    jobState,
    progress: typeof progress === 'number' ? progress : null,
    hash: report.hash ?? null,
    error: report.errorMessage ?? null,
  };
}
