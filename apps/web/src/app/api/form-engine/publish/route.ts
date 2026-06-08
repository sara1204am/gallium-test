/**
 * POST /api/form-engine/publish
 *
 * Build the active-component package AND apply it in-process to the runtime
 * tables (form_definition, catalog/catalog_item, translation) inside a single
 * Prisma transaction.
 *
 * Body: { mode?: 'apply' | 'import-all'; overwriteEditableCatalogs?: boolean }
 *   Accepted for forward-compatibility; the current publish service applies the
 *   full active-component package unconditionally (editable-catalog merge policy
 *   is enforced inside the service).
 *
 * Casbin: form-engine / publish (the consequential action — SD-1).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { resolveSingletonProjectId } from '@/server/services/form-engine/authoring.service';
import { publish } from '@/server/services/form-engine/publish.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const publishBodySchema = z
  .object({
    mode: z.enum(['apply', 'import-all']).default('apply'),
    overwriteEditableCatalogs: z.boolean().default(false),
  })
  .strict();

export const POST = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'publish');
  // Body is forward-compat only; tolerate an empty/missing body.
  const raw = await req.json().catch(() => ({}));
  publishBodySchema.parse(raw);

  const projectId = await resolveSingletonProjectId(ctx.prisma);
  if (!projectId) throw new NotFoundError('no_form_engine_project');

  const result = await publish(ctx, projectId);
  return json(result);
});
