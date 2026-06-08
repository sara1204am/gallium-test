// [WIZ-EPIC] Wizard finish — creates the ReportTemplate from wizard data.
// This is a genuine mutation (creates a DB record), so CSRF is enforced (P1-8).
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { prisma } from '@/server/prisma';
import { effectiveTemplateParameters } from '@/server/reports/template-parameters';
import type { Datasource } from '@ga10/shared';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  name: z.string().min(1).max(50),
  description: z.string().max(200).optional(),
  canvasJson: z.record(z.unknown()).optional(),
  datasource: z.record(z.unknown()).optional(),
});

const BLANK_CANVAS = {
  schemaVersion: 1,
  pages: [{ id: 'page-1', size: 'A4', orientation: 'portrait', margins: { top: 36, right: 36, bottom: 36, left: 36 }, elements: [] }],
  selectedPageId: 'page-1',
  selectedElementIds: [],
};

export const POST = withAuth(async ({ req, claims }) => {
  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await req.json());
  } catch {
    return error(400, 'invalid_body');
  }

  const newId = crypto.randomUUID();
  const datasources = (body.datasource ? [body.datasource] : []) as unknown as Datasource[];
  const template = await prisma.reportTemplate.create({
    data: {
      id: newId,
      name: body.name.trim(),
      description: body.description,
      slug: `template-${newId}`,
      category: 'general',
      tags: [],
      version: '1.0',
      engine: 'auto',
      canvasJson: (body.canvasJson ?? BLANK_CANVAS) as Parameters<typeof prisma.reportTemplate.create>[0]['data']['canvasJson'],
      datasources: datasources as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['datasources'],
      // Derived from each datasource's declared params + the intrinsic params of
      // any internal whitelisted query, so the generation prompt (which reads
      // template.parameters) matches what the query needs.
      parameters: effectiveTemplateParameters(datasources) as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['parameters'],
      ownerId: claims.sub,
      updatedAt: Date.now() / 1000,
    },
    select: { id: true, name: true },
  });

  return json(template, 201);
}, { csrf: true, roles: [] });
