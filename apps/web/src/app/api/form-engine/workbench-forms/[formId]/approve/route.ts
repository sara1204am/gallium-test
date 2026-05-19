/**
 * POST /api/form-engine/workbench-forms/[formId]/approve
 *
 * Reviewer Mode "approve" stamp. Sets reviewerApproved = true and captures
 * the approver's JWT sub + timestamp. Idempotent.
 *
 * Casbin: form-engine / author
 * Ported from casper-zn45 POST /workbench-forms/:formId/approve.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { approveWorkbenchFormService } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';

// ─── Handler ──────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export async function POST(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx, claims } = auth;

  try {
    const { formId } = await context.params;
    await approveWorkbenchFormService(ctx, formId, claims.email);
    return json({ ok: true, formId });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/workbench-forms/[formId]/approve');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
