import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { TooManyRequestsError, NotFoundError, ValidationError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { createHash } from 'node:crypto';
import { storage } from '@/server/storage/storage';
import { prisma as db } from '@/server/prisma';
import type { CanvasState, Datasource } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface PublicReportConfig {
  isPublic: boolean;
  paramsLocked?: boolean;
  showWatermark?: boolean;
  rateLimitPerIp?: number;
  globalRateLimit?: number;
  expiresAt?: string;
}

const bodySchema = z.object({
  templateId: z.string().uuid(),
  params: z.record(z.unknown()).default({}),
}).strict();

function isParamsMap(params: Record<string, unknown>): boolean {
  const values = Object.values(params);
  return values.length > 0 && values.every((v) => v !== null && typeof v === 'object' && !Array.isArray(v));
}

function getParamsForDs(params: Record<string, unknown>, dsId: string): Record<string, unknown> {
  if (isParamsMap(params)) return (params[dsId] as Record<string, unknown>) ?? {};
  return params;
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  );
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch (e) {
      if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
      throw e;
    }

    const template = await db.reportTemplate.findFirst({
      where: { id: body.templateId, isPublished: true },
      include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!template) throw new NotFoundError('template_not_found');

    const publicConfig = (template.publicConfig as unknown as PublicReportConfig | null) ?? null;
    if (!publicConfig?.isPublic) throw new NotFoundError('not_public');

    if (publicConfig.expiresAt && new Date(publicConfig.expiresAt) < new Date()) {
      throw new NotFoundError('report_expired');
    }

    // Rate limit by IP
    const ipLimit = publicConfig.rateLimitPerIp ?? 10;
    await consumeRateLimit(redis, { name: `pub-gen:${template.slug}`, points: ipLimit, duration: 3600 }, ip);

    // Global rate limit
    const globalLimit = publicConfig.globalRateLimit ?? Number(process.env.MAX_PUBLIC_REPORTS_PER_HOUR ?? 100);
    await consumeRateLimit(redis, { name: `pub-gen-global:${template.slug}`, points: globalLimit, duration: 3600 }, 'global');

    const version = template.versions[0];
    if (!version) throw new NotFoundError('no_template_version');

    const incomingParams = publicConfig.paramsLocked ? {} : body.params;
    const datasources = (template.datasources as unknown as Datasource[]) ?? [];
    const resolvedData: Record<string, unknown[]> = {};
    for (const ds of datasources) {
      resolvedData[ds.id] = await resolveDatasource(ds, getParamsForDs(incomingParams, ds.id), `public:${ip}`);
    }

    const canvas = version.canvasJson as unknown as CanvasState;
    const buffer = await generatePdfBuffer(canvas, resolvedData);
    const hash = createHash('sha256').update(buffer).digest('hex');

    const generatedReport = await prisma.generatedReport.create({
      data: {
        templateId: template.id,
        status: 'done',
        params: body.params as never,
        output: 'pdf',
        engine: 'frontend',
        requestedBy: `public:${ip}`,
        fileSize: buffer.length,
        hash,
        pageCount: canvas.pages.length,
      },
    });

    const s3Key = `reports/${generatedReport.id}.pdf`;
    await storage.presign(s3Key, 'put', 300);
    await prisma.generatedReport.update({ where: { id: generatedReport.id }, data: { filePath: s3Key } });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${template.slug}.pdf"`,
        'X-Report-Hash': hash,
      },
    });
  } catch (e) {
    if (e instanceof TooManyRequestsError) {
      return NextResponse.json({ error: { code: 'too_many_requests' } }, { status: 429 });
    }
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
