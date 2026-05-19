/**
 * POST /api/form-engine/workbench-forms/[formId]/undo
 *
 * Per-field undo. Replays the most recent non-undone undo-log entry for the
 * acting user, restoring its `beforeState` onto the live form. The undo-log
 * is written by the autosave PUT path (see ../route.ts).
 *
 * Casbin: form-engine / author
 * Ported from casper-zn45 POST /workbench-forms/:formId/undo.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { undoFormEdit } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ formId: string }> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx, claims } = auth;

  try {
    const { formId } = await context.params;
    const entry = await undoFormEdit(ctx, formId, claims.sub);
    return json({ ok: true, undone: entry !== null, entry });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/workbench-forms/[formId]/undo');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
