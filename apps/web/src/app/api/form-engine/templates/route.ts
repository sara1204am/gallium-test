// REQ-29: GET /api/form-engine/templates       — list available templates.
//          POST /api/form-engine/templates       — create a template.
//          POST /api/form-engine/templates?seed=1 — clone a template into a
//                                                   new workbench form.

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import {
  listTemplates,
  createTemplate,
  seedWorkbenchFromTemplate,
} from '@/server/services/form-engine/templates.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  return json({ items: await listTemplates(ctx) });
});

const createSchema = z
  .object({
    name: z.string().min(1).max(200),
    slug: z.string().min(1).max(200).regex(/^[a-z0-9-]+$/),
    description: z.string().max(2000).nullish(),
    categoryId: z.string().max(50).nullish(),
    fields: z.unknown().optional(),
    catalogs: z.unknown().optional(),
    columns: z.unknown().optional(),
  })
  .strict();

const seedSchema = z
  .object({
    templateId: z.string().min(1).max(50),
    projectId: z.string().min(1).max(50),
    componentId: z.string().max(50).nullish(),
  })
  .strict();

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const allowed = await enforce(ctx.user?.roles ?? [], 'form:templates', 'write');
  if (!allowed) throw new ForbiddenError('templates_write_denied');

  const url = req.nextUrl;
  const isSeed = url.searchParams.get('seed') === '1';

  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });

  if (isSeed) {
    const input = seedSchema.parse(raw);
    const result = await seedWorkbenchFromTemplate(ctx, input.templateId, {
      projectId: input.projectId,
      componentId: input.componentId ?? null,
    });
    return json(result);
  }

  const input = createSchema.parse(raw);
  const row = await createTemplate(ctx, claims.sub, {
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    categoryId: input.categoryId ?? null,
    fields: input.fields,
    catalogs: input.catalogs,
    columns: input.columns,
  });
  return json({ id: row.id, slug: row.slug });
});
