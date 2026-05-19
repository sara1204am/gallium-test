/**
 * POST /api/form-engine/publish
 *
 * P1 — Build the package AND apply it in-process to the runtime tables
 * (form_definition, catalog/catalog_item, translation) inside a single Prisma
 * transaction. Casbin: form-engine / publish (the consequential action — SD-1).
 *
 * Body: { mode?: 'apply' | 'import-all'; overwriteEditableCatalogs?: boolean }
 *   The body is accepted for forward-compatibility; the current FE-3 publish
 *   service (`publish(ctx, projectId)`) applies the full active-component
 *   package unconditionally — editable-catalog merge policy is enforced inside
 *   the service per integration-guide §6.4.
 * Ported from casper-zn45 /apply-self route.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, NotFoundError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { resolveSingletonProjectId } from '@/server/services/form-engine/authoring.service';
import { publish } from '@/server/services/form-engine/publish.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

const publishBodySchema = z
  .object({
    mode: z.enum(['apply', 'import-all']).default('apply'),
    overwriteEditableCatalogs: z.boolean().default(false),
  })
  .strict();

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  // CSRF must come before auth so we get a clear error for CSRF failures.
  verifyCsrf(req);

  const auth = await requireFeAuth(req, 'publish');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const raw = await req.json().catch(() => ({}));
    const body = publishBodySchema.safeParse(raw);
    if (!body.success) return fromHttpError(new ValidationError(body.error.flatten()));

    const projectId = await resolveSingletonProjectId(ctx.prisma);
    if (!projectId) {
      return fromHttpError(new NotFoundError('no_form_engine_project'));
    }

    const result = await publish(ctx, projectId);
    return json(result, 200);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/publish: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
