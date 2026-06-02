import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { verifyApiKey } from '@/server/services/report-api-key.service';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { selectEngine } from '@/server/reports/engine/engine-selector';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { NotFoundError, UnauthorizedError, ValidationError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { reportGenerateQueue } from '@/server/queues/report-generate.queue';
import { buildParamsValidator } from '@/server/reports/params-validator';
import type { CanvasState, Datasource, ParameterDef } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractApiKey(req: NextRequest): string {
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization');
  if (!header) throw new UnauthorizedError('missing_api_key');
  return header.startsWith('Bearer ') ? header.slice(7) : header;
}

const bodySchema = z.object({
  params: z.record(z.unknown()).default({}),
  output: z.enum(['pdf', 'docx']).default('pdf'),
}).strict();

export async function POST(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await routeCtx.params;
    const fullKey = extractApiKey(req);
    const { keyRecord } = await verifyApiKey(fullKey, slug);

    await consumeRateLimit(
      redis,
      { name: 'report-api-v1-async', points: keyRecord.rateLimit, duration: 3600 },
      keyRecord.id,
    );

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch (e) {
      if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
      throw e;
    }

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
      buildParamsValidator(paramDefs).parse(body.params);
    } catch (e) {
      if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
      throw e;
    }

    const userId = `apikey:${keyRecord.id}`;
    const datasources = (template.datasources as unknown as Datasource[]) ?? [];
    const flatParams = body.params;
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
    const requiresSignature = Boolean((template as Record<string, unknown>)['requiresSignature']);
    const hasSubreports = canvas.pages.some((p) => p.elements.some((el) => el.type === 'subreport'));
    const hasComplexCharts = canvas.pages.some((p) => p.elements.some((el) => el.type === 'chart'));
    // Total resolved rows across all datasets — drives the >500 backend-routing rule.
    const dataRowCount = Object.values(resolvedData).reduce((sum, rows) => sum + rows.length, 0);

    const engine = selectEngine({ requiresSignature, hasSubreports, hasComplexCharts, pageCount, dataRowCount });

    const generatedReport = await prisma.generatedReport.create({
      data: {
        templateId: template.id,
        status: 'pending',
        params: flatParams as never,
        output: body.output,
        engine,
        requestedBy: userId,
      },
    });

    const job = await reportGenerateQueue.add('generate', {
      generatedReportId: generatedReport.id,
      templateId: template.id,
      resolvedData,
      output: body.output,
      engine: 'backend',
      userId,
    });
    await prisma.generatedReport.update({
      where: { id: generatedReport.id },
      data: { jobId: job.id ?? null },
    });

    return NextResponse.json(
      { jobId: job.id, generatedReportId: generatedReport.id },
      { status: 202 },
    );
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
