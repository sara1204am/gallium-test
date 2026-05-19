/**
 * POST /api/form-engine/components/[componentId]/general-info-form/sync
 *
 * Creates (or refreshes) the role='common-fields' workbench form whose
 * `fields` array tracks the component's `commonFields` JSONB column.
 * Idempotent — safe to call after any PUT to the component's commonFields.
 *
 * Casbin: form-engine / author
 * Ported from casper-zn45 POST /projects/:id/components/:id/general-info-form/sync
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { syncGeneralInfoFormService } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../../_helpers/fe-auth';

// ─── Handler ──────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { componentId: string };

export async function POST(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { componentId } = await context.params;
    const result = await syncGeneralInfoFormService(ctx, componentId);
    return json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/components/[componentId]/general-info-form/sync');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
