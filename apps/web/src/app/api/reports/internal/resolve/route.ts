import { type NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/server/prisma';
import { env } from '@/server/env';
import { resolveTemplateData } from '@/server/reports/resolve-template-data';
import type { Datasource } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Trusted worker→web endpoint: resolve a template's datasources into REAL rows
// for a given userId (RLS preserved). Used by the subscription worker, which
// can't import the web-only resolver. Guarded by a shared secret — it accepts a
// userId, so it must never be reachable without the secret.

const bodySchema = z.object({
  templateId: z.string().min(1),
  params: z.record(z.unknown()).default({}),
  userId: z.string().min(1),
});

function secretOk(provided: string | null): boolean {
  const expected = env.INTERNAL_API_SECRET;
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!secretOk(req.headers.get('x-internal-secret'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  }

  const template = await prisma.reportTemplate.findUnique({
    where: { id: body.templateId },
    select: { datasources: true, publishedVersionId: true },
  });
  if (!template) {
    return NextResponse.json({ error: 'template_not_found' }, { status: 404 });
  }

  // End-user delivery (subscriptions): resolve against the PUBLISHED snapshot's
  // datasources, not the live draft, so scheduled reports match what was published.
  let datasources = (template.datasources as unknown as Datasource[]) ?? [];
  if (template.publishedVersionId) {
    const v = await prisma.reportTemplateVersion.findUnique({
      where: { id: template.publishedVersionId },
      select: { datasources: true },
    });
    if (v?.datasources) datasources = v.datasources as unknown as Datasource[];
  }
  const resolvedData = await resolveTemplateData(datasources, body.params, body.userId);
  return NextResponse.json({ resolvedData });
}
