import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { translateCanvasLabels } from '@ga10/shared';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { verifyApiKey } from '@/server/services/report-api-key.service';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { selectEngine } from '@/server/reports/engine/engine-selector';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { NotFoundError, UnauthorizedError, ValidationError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { createHash } from 'node:crypto';
import { storage } from '@/server/storage/storage';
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

export async function GET(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await routeCtx.params;
    const fullKey = extractApiKey(req);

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

    // Parse flat query params — passed to every datasource
    const flatParams: Record<string, unknown> = {};
    req.nextUrl.searchParams.forEach((val, key) => { flatParams[key] = val; });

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
    const hasSubreports = canvas.pages.some((p) => p.elements.some((el) => el.type === 'subreport'));
    const hasComplexCharts = canvas.pages.some((p) => p.elements.some((el) => el.type === 'chart'));
    // Total resolved rows across all datasets — drives the >500 backend-routing rule.
    const dataRowCount = Object.values(resolvedData).reduce((sum, rows) => sum + rows.length, 0);

    const engine = selectEngine({ requiresSignature, hasSubreports, hasComplexCharts, pageCount, dataRowCount });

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

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${slug}.pdf"`,
          'X-Report-Id': generatedReport.id,
          'X-Report-Hash': hash,
        },
      });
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
      requiresDocusealSignature: version.requiresDocusealSignature ?? template.requiresDocusealSignature,
      signatureReason: version.signatureReason ?? template.signatureReason,
    });
    await prisma.generatedReport.update({
      where: { id: generatedReport.id },
      data: { jobId: job.id ?? null },
    });

    return NextResponse.json(
      { jobId: job.id, generatedReportId: generatedReport.id, engine: 'backend' },
      { status: 202 },
    );
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function POST(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  return GET(req, routeCtx);
}
