// POST /api/reports/definitions/[id]/pdf
//
// Queues a PDF render job for a canvas-based `report_definition`.
// This is the `kind: 'definition'` branch that extends the existing PDF
// pipeline (REPORT_DESIGNER_DESIGN §8).
//
// The Handlebars/template path lives at POST /api/reports/pdf and is
// unchanged. This route targets only report_definition rows (not
// report_template rows).
//
// Body:
//   { dataSourceParams?: Record<string, Record<string, unknown>> }
//   — per-dataSource-id param overrides; optional.
//
// Response 202:
//   { jobId: string, executionId: string }
//
// The client polls GET /api/reports/jobs/[jobId] (existing job-status route)
// to track progress and retrieve the download URL.

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { getDefinition, createPendingExecution } from '@/server/services/report-runner.service';
import { reportCanvasSchema } from '@ga10/shared';
import { reportRenderDefinitionQueue } from '@/server/queues/report-render-definition.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    /**
     * Per–data-source-id parameter overrides.
     * Keys are the DataSource.id values in the canvas; values are the raw
     * params for that data source's `runner.ts` query.
     */
    dataSourceParams: z.record(z.record(z.unknown())).default({}),
  })
  .strict();

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  await consumeRateLimit(
    ctx.redis,
    { name: 'report-pdf-definition', points: 5, duration: 60 },
    claims.sub,
  );

  const { id } = params;
  const row = await getDefinition(ctx, id);

  // Validate the stored canvas before queuing — reject malformed rows early.
  const canvasResult = reportCanvasSchema.safeParse(row.canvas);
  if (!canvasResult.success) {
    throw new ValidationError({ canvas: canvasResult.error.flatten() });
  }
  const canvas = canvasResult.data;

  const rawBody = await req.json().catch(() => ({}));
  const { dataSourceParams } = bodySchema.parse(rawBody);

  // Pre-create the execution row so the job-status poll can reference it
  // even before the worker starts.
  const execution = await createPendingExecution(ctx, {
    // report_execution.templateId references report_template — for canvas
    // definitions we use the definitionId; the field is a free FK string.
    // Future: a `definitionId` column on `report_execution` would give
    //         first-class definition tracking; `templateId` is reused now.
    templateId: id,
    userId: claims.sub,
    params: dataSourceParams,
    format: 'pdf',
  });

  const job = await reportRenderDefinitionQueue.add('render-definition-pdf', {
    definitionId: id,
    canvas,
    dataSourceParams,
    userId: claims.sub,
    executionId: execution.id,
  });

  return json({ jobId: job.id, executionId: execution.id }, 202);
});
