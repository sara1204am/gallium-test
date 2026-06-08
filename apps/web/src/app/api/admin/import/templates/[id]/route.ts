import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { getTemplate, deleteTemplate } from '@/server/services/data-import-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  parentMapping: z.record(z.string(), z.string()).optional(),
  childMapping: z.record(z.string(), z.string()).optional(),
  isSharedWithOffice: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, { message: 'at least one field required' });

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'data_import:templates', 'read'))) {
    throw new ForbiddenError('templates_read_denied');
  }

  const template = await getTemplate(ctx, params.id);
  if (template.ownerId !== claims.sub && !template.isSharedWithOffice) {
    throw new ForbiddenError('not_owner');
  }
  return json(template);
}, { csrf: false });

export const PATCH = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = patchSchema.parse(raw);

  if (!(await enforce(claims.roles, 'data_import:templates', 'write'))) {
    throw new ForbiddenError('templates_write_denied');
  }

  const existing = await getTemplate(ctx, params.id);
  if (existing.ownerId !== claims.sub) throw new ForbiddenError('not_owner');

  const data: Record<string, unknown> = { updatedAt: Date.now() };
  if (input.name !== undefined) data.name = input.name;
  if (input.parentMapping !== undefined) data.parentMapping = input.parentMapping;
  if (input.childMapping !== undefined) data.childMapping = input.childMapping;
  if (input.isSharedWithOffice !== undefined) data.isSharedWithOffice = input.isSharedWithOffice;

  const updated = await ctx.prisma.data_import_template.update({
    where: { id: params.id },
    data,
  });
  return json(updated);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'data_import:templates', 'write'))) {
    throw new ForbiddenError('templates_write_denied');
  }

  await deleteTemplate(ctx, params.id, claims.sub, claims.roles);
  return json({ id: params.id, deleted: true });
});
