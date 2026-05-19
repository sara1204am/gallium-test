/**
 * POST /api/form-engine/catalogs/dedup-exact
 *
 * Would deduplicate catalogs whose options are exact duplicates and merge
 * them. This is an UNIMPLEMENTED future feature — it did not exist in the
 * legacy platform and has not been specified. The repository function is a
 * verified no-op (`{ merged: 0, removed: 0 }`); the route stays LIVE and
 * returns `{ notImplemented: true, ... }` so the UI surfaces a clear
 * "not available yet" instead of a 404.
 *
 * Casbin: form-engine / author
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { dedupCatalogsService } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const result = await dedupCatalogsService(ctx);
    // `notImplemented` flags this as an unbuilt future feature; the call
    // itself succeeds with a no-op result.
    return json({ ok: true, notImplemented: true, ...result });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/catalogs/dedup-exact');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
