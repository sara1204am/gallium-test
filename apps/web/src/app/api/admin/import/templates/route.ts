import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { resolveOfficeScope, narrowOfficeScope } from '@/server/auth/office-scope';
import {
  listMyTemplates,
  listOfficeSharedTemplates,
  createTemplate,
  type CreateTemplateInput,
} from '@/server/services/data-import-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const templateSchema = z.object({
  name: z.string().min(1).max(255),
  entityType: z.string().min(1).max(50),
  level: z.enum(['SINGLE', 'MULTI']).default('SINGLE'),
  parentMapping: z.record(z.string(), z.string()).optional(),
  childMapping: z.record(z.string(), z.string()).optional(),
  isSharedWithOffice: z.boolean().default(false),
});

export const GET = withAuth(async ({ ctx, claims }) => {
  if (!(await enforce(claims.roles, 'data_import:templates', 'read'))) {
    throw new ForbiddenError('templates_read_denied');
  }

  const scope = await resolveOfficeScope(ctx, 'data_import:templates');
  const officeId = narrowOfficeScope(scope, null);

  const mine = await listMyTemplates(ctx, claims.sub);
  const shared = officeId && officeId.length > 0
    ? (await Promise.all(officeId.map((id) => listOfficeSharedTemplates(ctx, id)))).flat()
    : [];

  return json({ templates: [...mine, ...shared] });
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = templateSchema.parse(raw);

  if (!(await enforce(claims.roles, `data_import:${input.entityType}`, 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  const createInput: CreateTemplateInput = {
    name: input.name,
    entityType: input.entityType,
    level: input.level,
    parentMapping: input.parentMapping ?? null,
    childMapping: input.childMapping ?? null,
    isSharedWithOffice: input.isSharedWithOffice,
  };

  const template = await createTemplate(ctx, claims.sub, createInput);
  return json(template, 201);
});
