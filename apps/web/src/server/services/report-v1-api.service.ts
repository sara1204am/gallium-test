import { z } from 'zod';
import { createHash } from 'node:crypto';
import { translateCanvasLabels } from '@ga10/shared';
import type { CanvasState, Datasource, ParameterDef } from '@ga10/shared';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { verifyApiKey } from '@/server/services/report-api-key.service';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { selectEngine } from '@/server/reports/engine/engine-selector';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { storage } from '@/server/storage/storage';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';
import { buildParamsValidator } from '@/server/reports/params-validator';

// Service layer for the v1 "Report as API" endpoints (API-key authenticated).
// Hosts the synchronous render + async enqueue. Lighter metadata/preview reads
// live in `report-template.service.ts` so the meta/preview routes don't pull in
// the BullMQ queue.

export type V1RenderResult =
  | { kind: 'pdf'; buffer: Buffer; hash: string; reportId: string; slug: string }
  | { kind: 'async'; jobId: string | null; generatedReportId: string };

/**
 * Synchronous v1 render (GET/POST `/api/reports/v1/[slug]`). Verifies the API
 * key, rate-limits per key, validates the flat query params, resolves
 * datasources and either renders inline (frontend engine) or enqueues a backend
 * job. Throws typed errors mapped by the handler.
 */
export async function renderV1Report(fullKey: string, slug: string, flatParams: Record<string, unknown>): Promise<V1RenderResult> {
  const { keyRecord } = await verifyApiKey(fullKey, slug);

  // Rate limit per API key
  await consumeRateLimit(
    redis,
    { name: 'report-api-v1', points: keyRecord.rateLimit, duration: 3600 },
    keyRecord.id,
  );

  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!template) throw new NotFoundError(`Template slug:${slug}`);

  const version = template.versions[0];
  if (!version) throw new NotFoundError('no_template_version');

  // §22.2: validate query params against the template's declared parameters
  // BEFORE resolving any datasource. Params + datasources come from the PUBLISHED
  // snapshot (the canvas already did), falling back to the draft for older audit
  // rows that predate the full-snapshot columns.
  const paramDefs = ((version.parameters as unknown as ParameterDef[] | null) ?? (template.parameters as unknown as ParameterDef[])) ?? [];
  try {
    buildParamsValidator(paramDefs).parse(flatParams);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  const userId = `apikey:${keyRecord.id}`;
  const datasources = ((version.datasources as unknown as Datasource[] | null) ?? (template.datasources as unknown as Datasource[])) ?? [];
  let resolvedData: Record<string, unknown[]>;
  try {
    resolvedData = Object.fromEntries(
      await Promise.all(datasources.map(async (ds) => [ds.id, await resolveDatasource(ds, flatParams, userId)])),
    );
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  const canvas = version.canvasJson as unknown as CanvasState;
  const pageCount = canvas.pages.length;
  const requiresSignature = version.requiresSignature ?? template.requiresSignature;
  const hasComplexCharts = canvas.pages.some((p) => p.elements.some((el) => el.type === 'chart'));
  // Total resolved rows across all datasets — drives the >500 backend-routing rule.
  const dataRowCount = Object.values(resolvedData).reduce((sum, rows) => sum + rows.length, 0);

  const engine = selectEngine({ requiresSignature, hasComplexCharts, pageCount, dataRowCount });

  const generatedReport = await prisma.generatedReport.create({
    data: {
      templateId: template.id,
      templateVersionId: version.id,
      status: 'pending',
      params: flatParams as never,
      output: 'pdf',
      engine,
      requestedBy: userId,
    },
  });

  if (engine === 'frontend') {
    // Resolve authored labels that are i18n keys against the API caller's locale
    // (Accept-Language); normal text and {{data tokens}} pass through unchanged.
    const localizedCanvas = translateCanvasLabels(canvas, await safeGetMessages());
    const buffer = await generatePdfBuffer(localizedCanvas, resolvedData);
    const hash = createHash('sha256').update(buffer).digest('hex');
    // P0-7: upload the buffer to object storage before recording filePath so
    // later /download resolves a real object (the PDF is still streamed inline).
    const s3Key = `reports/${generatedReport.id}.pdf`;
    await storage.put(s3Key, buffer, 'application/pdf');

    await prisma.generatedReport.update({
      where: { id: generatedReport.id },
      data: { status: 'done', filePath: s3Key, fileSize: buffer.length, pageCount, hash },
    });

    return { kind: 'pdf', buffer, hash, reportId: generatedReport.id, slug };
  }

  // Backend engine — enqueue and poll
  const job = await reportGenerateQueue.add('generate', {
    generatedReportId: generatedReport.id,
    templateId: template.id,
    resolvedData,
    output: 'pdf',
    engine: 'backend',
    userId,
    // Match signing to the rendered snapshot version.
    requiresSignature,
    signatureReason: version.signatureReason ?? template.signatureReason,
  });
  await prisma.generatedReport.update({
    where: { id: generatedReport.id },
    data: { jobId: job.id ?? null },
  });

  return { kind: 'async', jobId: job.id ?? null, generatedReportId: generatedReport.id };
}

/**
 * Always-async v1 render (POST `/api/reports/v1/[slug]/async`). Verifies the API
 * key, rate-limits, validates the JSON-body params, resolves datasources and
 * enqueues a backend job. Returns the job + report ids.
 */
export async function enqueueV1Report(
  fullKey: string,
  slug: string,
  params: Record<string, unknown>,
  output: 'pdf' | 'docx',
): Promise<{ jobId: string | null; generatedReportId: string }> {
  const { keyRecord } = await verifyApiKey(fullKey, slug);

  await consumeRateLimit(
    redis,
    { name: 'report-api-v1-async', points: keyRecord.rateLimit, duration: 3600 },
    keyRecord.id,
  );

  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!template) throw new NotFoundError(`Template slug:${slug}`);

  const version = template.versions[0];
  if (!version) throw new NotFoundError('no_template_version');

  // §22.2: validate incoming params against the template's declared parameters
  // BEFORE resolving any datasource. `parameters` is a Prisma Json column.
  const paramDefs = (template.parameters as unknown as ParameterDef[]) ?? [];
  try {
    buildParamsValidator(paramDefs).parse(params);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  const userId = `apikey:${keyRecord.id}`;
  const datasources = (template.datasources as unknown as Datasource[]) ?? [];
  let resolvedData: Record<string, unknown[]>;
  try {
    resolvedData = Object.fromEntries(
      await Promise.all(datasources.map(async (ds) => [ds.id, await resolveDatasource(ds, params, userId)])),
    );
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  const canvas = version.canvasJson as unknown as CanvasState;
  const pageCount = canvas.pages.length;
  const requiresSignature = Boolean((template as Record<string, unknown>)['requiresSignature']);
  const hasComplexCharts = canvas.pages.some((p) => p.elements.some((el) => el.type === 'chart'));
  // Total resolved rows across all datasets — drives the >500 backend-routing rule.
  const dataRowCount = Object.values(resolvedData).reduce((sum, rows) => sum + rows.length, 0);

  const engine = selectEngine({ requiresSignature, hasComplexCharts, pageCount, dataRowCount });

  const generatedReport = await prisma.generatedReport.create({
    data: {
      templateId: template.id,
      status: 'pending',
      params: params as never,
      output,
      engine,
      requestedBy: userId,
    },
  });

  const job = await reportGenerateQueue.add('generate', {
    generatedReportId: generatedReport.id,
    templateId: template.id,
    resolvedData,
    output,
    engine: 'backend',
    userId,
  });
  await prisma.generatedReport.update({
    where: { id: generatedReport.id },
    data: { jobId: job.id ?? null },
  });

  return { jobId: job.id ?? null, generatedReportId: generatedReport.id };
}
