import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { prisma } from '@/server/prisma';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_CANVAS = {
  schemaVersion: 1,
  pages: [
    {
      id: 'page-1',
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 36, right: 36, bottom: 36, left: 36 },
      elements: [],
    },
  ],
  selectedPageId: 'page-1',
  selectedElementIds: [],
};

const createSchema = z.object({
  name: z.string().min(1).max(120).default('Nueva plantilla'),
});

export const GET = withAuth(async () => {
  const templates = await prisma.reportTemplate.findMany({
    where: { isPublished: true, softDelete: false },
    select: { id: true, name: true, slug: true, category: true },
    orderBy: { name: 'asc' },
  });
  return json(templates);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  const body = createSchema.parse(await req.json());
  const newId = crypto.randomUUID();
  const template = await prisma.reportTemplate.create({
    data: {
      id: newId,
      name: body.name,
      slug: `template-${newId}`,
      category: 'general',
      tags: [],
      version: '1.0',
      engine: 'auto',
      canvasJson: DEFAULT_CANVAS as unknown as Parameters<typeof prisma.reportTemplate.create>[0]['data']['canvasJson'],
      datasources: [],
      parameters: [],
      ownerId: claims.sub,
      updatedAt: Date.now() / 1000,
    },
    select: { id: true, name: true },
  });
  return json(template, 201);
}, { csrf: true, roles: [] });
