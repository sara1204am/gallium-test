/**
 * GET  /api/form-engine/templates                      — list available templates
 * POST /api/form-engine/templates                      — create a template
 * POST /api/form-engine/templates?seed=1&templateId=… — clone a template into a
 *                                                        new workbench form on the
 *                                                        singleton project
 *
 * Casbin: form-engine / read (GET, list); form:templates / write (POST create);
 * form-engine / author (POST seed — it writes into the workbench).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError, BadRequestError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import {
  templateCreateSchema,
  seedFromTemplateSchema,
} from '@/server/http/schemas/form-engine';
import {
  listTemplates,
  createTemplate,
  seedWorkbenchFromTemplate,
} from '@/server/services/form-engine/templates.service';
import { resolveSingletonProjectId } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const seedQuerySchema = z.object({
  templateId: z.string().min(1).max(50),
});

export const GET = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'read');
  return json({ items: await listTemplates(ctx) });
}, { csrf: false });

export const POST = withAuth(async ({ req, claims, ctx }) => {
  const url = req.nextUrl;
  const isSeed = url.searchParams.get('seed') === '1';

  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });

  if (isSeed) {
    // Seeding writes a new workbench form — gated on the authoring action.
    await enforceFe(claims.roles, 'author');
    const { templateId } = seedQuerySchema.parse(
      Object.fromEntries(url.searchParams),
    );
    const input = seedFromTemplateSchema.parse(raw);
    const projectId = await resolveSingletonProjectId(ctx.prisma);
    if (!projectId) throw new BadRequestError('no_form_engine_project');
    const result = await seedWorkbenchFromTemplate(ctx, templateId, {
      projectId,
      componentId: input.componentId ?? null,
    });
    return json(result);
  }

  // Creating a template touches the cross-project template library.
  const allowed = await enforce(ctx.user?.roles ?? [], 'form:templates', 'write');
  if (!allowed) throw new ForbiddenError('templates_write_denied');

  const input = templateCreateSchema.parse(raw);
  const row = await createTemplate(ctx, claims.sub, {
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    categoryId: input.categoryId ?? null,
    fields: input.fields,
    catalogs: input.catalogs,
    columns: input.columns,
  });
  return json({ id: row.id, slug: row.slug }, 201);
});
