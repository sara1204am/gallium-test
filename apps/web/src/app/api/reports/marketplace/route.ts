import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { z } from 'zod';
import { listPublishedTemplates, publishReportTemplate, getReportTemplateCategories } from '@/server/services/report-marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listSchema = z.object({
  category: z.string().optional(),
  engine: z.string().optional(),
  search: z.string().optional(),
  tags: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
  excludeOwn: z.coerce.boolean().default(false),
});

export const GET = withAuth(async ({ req, claims }) => {
  const url = new URL(req.url);
  const params = listSchema.parse(Object.fromEntries(url.searchParams));
  const [data, categories] = await Promise.all([
    listPublishedTemplates(
      {
        category: params.category,
        engine: params.engine,
        search: params.search,
        tags: params.tags ? params.tags.split(',').filter(Boolean) : undefined,
        cursor: params.cursor,
        limit: params.limit,
        excludeOwnerId: params.excludeOwn ? claims.sub : undefined,
      },
      { userId: claims.sub, roles: claims.roles },
    ),
    getReportTemplateCategories(),
  ]);
  return json({ ...data, categories });
}, { csrf: false });

const publishSchema = z.object({
  templateId: z.string().uuid(),
});

export const POST = withAuth(async ({ req, claims }) => {
  const body = publishSchema.parse(await req.json());
  const result = await publishReportTemplate(body.templateId, { userId: claims.sub, roles: claims.roles });
  return json(result, 200);
}, { csrf: true, roles: [] });
