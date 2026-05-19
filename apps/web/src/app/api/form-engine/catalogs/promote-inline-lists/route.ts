/**
 * POST /api/form-engine/catalogs/promote-inline-lists
 *
 * Would promote inline `choiceLists` entries to shared catalogs. This is an
 * UNIMPLEMENTED future feature — it did not exist in the legacy platform and
 * has not been specified. The repository function is a verified no-op
 * (`{ promoted: 0 }`); the route stays LIVE and returns
 * `{ notImplemented: true, ... }`.
 *
 * Casbin: form-engine / author
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { promoteInlineListsService } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const result = await promoteInlineListsService(ctx);
    return json({ ok: true, notImplemented: true, ...result });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/catalogs/promote-inline-lists');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
