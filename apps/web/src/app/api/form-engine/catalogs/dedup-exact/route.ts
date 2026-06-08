/**
 * POST /api/form-engine/catalogs/dedup-exact
 *
 * Would deduplicate catalogs whose options are exact duplicates and merge them.
 * This is an UNIMPLEMENTED future feature — the backing service is a verified
 * no-op (`{ merged: 0, removed: 0 }`). The route stays LIVE and returns
 * `{ notImplemented: true, ... }` so the UI surfaces a clear "not available
 * yet" instead of a 404.
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { dedupCatalogsService } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const result = await dedupCatalogsService(ctx);
  // `notImplemented` flags this as an unbuilt future feature; the call itself
  // succeeds with a no-op result.
  return json({ ok: true, notImplemented: true, ...result });
});
