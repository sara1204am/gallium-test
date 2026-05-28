import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { selectEngine } from '@/server/reports/engine/engine-selector';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { generateDocx } from '@/server/reports/engine/docx-engine';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';
import { storage } from '@/server/storage/storage';
import { createHash } from 'node:crypto';
import type { CanvasState, Datasource } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  templateId: z.string().uuid(),
  params:     z.record(z.unknown()).default({}),
  output:     z.enum(['pdf', 'docx', 'preview']).default('pdf'),
  engine:     z.enum(['auto', 'frontend', 'backend']).default('auto'),
}).strict();

/** True when every value in `params` is a non-null plain object — i.e. it's a ParamsMap keyed by datasource ID. */
function isParamsMap(params: Record<string, unknown>): boolean {
  const values = Object.values(params);
  return values.length > 0 && values.every((v) => v !== null && typeof v === 'object' && !Array.isArray(v));
}

function getParamsForDs(params: Record<string, unknown>, dsId: string): Record<string, unknown> {
  if (isParamsMap(params)) {
    return (params[dsId] as Record<string, unknown>) ?? {};
  }
  return params;
}

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'report-generate', points: 60, duration: 3600 }, claims.sub);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw new ValidationError({ code: 'invalid_body' });
  }

  const { templateId, output, engine: requestedEngine } = body;

  const template = await prisma.reportTemplate.findUnique({
    where: { id: templateId, isPublished: true },
    include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!template) throw new NotFoundError(`Template ${templateId}`);

  // Use latest snapshot version if one exists, otherwise fall back to template's own canvasJson
  const versionCanvas = template.versions[0]?.canvasJson;
  const canvas = (versionCanvas ?? template.canvasJson) as unknown as CanvasState;
  const pageCount = canvas.pages.length;

  // Resolve each datasource. Accepts both flat params { key: val } and ParamsMap { dsId: { key: val } }.
  const datasources = (template.datasources as unknown as Datasource[]) ?? [];
  const resolvedData: Record<string, unknown[]> = {};
  for (const ds of datasources) {
    resolvedData[ds.id] = await resolveDatasource(ds, getParamsForDs(body.params, ds.id), claims.sub);
  }

  const requiresSignature = Boolean((template as Record<string, unknown>)['requiresSignature']);
  const hasSubreports = canvas.pages.some((p) => p.elements.some((e) => e.type === 'subreport'));
  const hasComplexCharts = canvas.pages.some((p) => p.elements.some((e) => e.type === 'chart'));

  const selectedEngine = selectEngine({
    requestedEngine,
    requiresSignature,
    hasSubreports,
    hasComplexCharts,
    pageCount,
  });

  const generatedReport = await prisma.generatedReport.create({
    data: {
      templateId,
      status: 'pending',
      params: body.params as never,
      output,
      engine: selectedEngine,
      requestedBy: claims.sub,
    },
  });

  if (selectedEngine === 'frontend') {
    let buffer: Buffer;
    let contentType: string;
    let ext: string;

    if (output === 'docx') {
      buffer = await generateDocx(canvas, resolvedData);
      contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      ext = 'docx';
    } else {
      buffer = await generatePdfBuffer(canvas, resolvedData);
      contentType = 'application/pdf';
      ext = 'pdf';
    }

    const hash = createHash('sha256').update(buffer).digest('hex');
    const s3Key = `reports/${generatedReport.id}.${ext}`;
    await storage.put(s3Key, buffer, contentType);

    await prisma.generatedReport.update({
      where: { id: generatedReport.id },
      data: { status: 'done', filePath: s3Key, fileSize: buffer.length, pageCount, hash },
    });

    return json({ generatedReportId: generatedReport.id, hash, engine: 'frontend' });
  }

  const job = await reportGenerateQueue.add('generate', {
    generatedReportId: generatedReport.id,
    templateId,
    resolvedData,
    output,
    engine: requestedEngine,
    userId: claims.sub,
  });

  await prisma.generatedReport.update({
    where: { id: generatedReport.id },
    data: { jobId: job.id ?? null },
  });

  return json({ jobId: job.id, generatedReportId: generatedReport.id, engine: 'backend' }, 202);
}, { csrf: true });
