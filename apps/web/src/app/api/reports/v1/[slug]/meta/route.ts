import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/prisma';
import { verifyApiKey } from '@/server/services/report-api-key.service';
import { NotFoundError, UnauthorizedError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import type { ParameterDef } from '@ga10/shared';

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
    await verifyApiKey(fullKey, slug);

    const template = await prisma.reportTemplate.findFirst({
      where: { slug, isPublished: true },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        parameters: true,
        versions: { orderBy: { createdAt: 'desc' }, take: 1, select: { version: true, createdAt: true } },
      },
    });
    if (!template) throw new NotFoundError(`Template slug:${slug}`);

    const latestVersion = template.versions[0] ?? null;

    return NextResponse.json({
      id: template.id,
      name: template.name,
      slug: template.slug,
      description: template.description,
      version: latestVersion?.version ?? null,
      versionCreatedAt: latestVersion?.createdAt ?? null,
      parameters: (template.parameters as unknown as ParameterDef[]) ?? [],
    });
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
