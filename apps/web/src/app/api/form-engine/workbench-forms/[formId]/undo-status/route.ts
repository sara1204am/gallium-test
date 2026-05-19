/**
 * GET /api/form-engine/workbench-forms/[formId]/undo-status
 *
 * Returns the undo/redo availability for the editor toolbar, scoped to the
 * acting user's undo-log history.
 *
 * Casbin: form-engine / read
 * Ported from casper-zn45 GET /workbench-forms/:formId/undo-status.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { getFormUndoStatus } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ formId: string }> },
) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx, claims } = auth;

  try {
    const { formId } = await context.params;
    const status = await getFormUndoStatus(ctx, formId, claims.sub);
    return json(status);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/workbench-forms/[formId]/undo-status');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
