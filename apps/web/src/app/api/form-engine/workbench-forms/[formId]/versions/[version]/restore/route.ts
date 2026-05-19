/**
 * POST /api/form-engine/workbench-forms/[formId]/versions/[version]/restore
 *
 * Restore a historical version as the new current state. History is
 * append-only: the live form's fields+choiceLists are overwritten to match
 * the restored snapshot, and a NEW version row is created (v = current + 1)
 * labeled "Restored from vN".
 *
 * Casbin: form-engine / author
 * Ported from casper-zn45 POST /form-versions/:formId/:version/restore.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, BadRequestError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { restoreFormVersion } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../../../_helpers/fe-auth';

// ─── Params ───────────────────────────────────────────────────────────────────

const paramsSchema = z.object({
  formId: z.string(),
  version: z.coerce.number().int().positive(),
});

// ─── Handler ──────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string; version: string };

export async function POST(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const rawParams = await context.params;
    const paramsParsed = paramsSchema.safeParse(rawParams);
    if (!paramsParsed.success) {
      return fromHttpError(new BadRequestError('invalid_version_number'));
    }
    const { formId, version } = paramsParsed.data;

    const result = await restoreFormVersion(ctx, formId, version);
    return json({ ...result, formId }, 200);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error(
      { err: e },
      'POST /api/form-engine/workbench-forms/[formId]/versions/[version]/restore',
    );
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
