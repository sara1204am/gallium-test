/**
 * POST /api/form-engine/catalogs/promote-inline-lists
 *
 * Would promote inline `choiceLists` entries to shared catalogs. This is an
 * UNIMPLEMENTED future feature — the backing service is a verified no-op
 * (`{ promoted: 0 }`). The route stays LIVE and returns
 * `{ notImplemented: true, ... }`.
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { promoteInlineListsService } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const result = await promoteInlineListsService(ctx);
  return json({ ok: true, notImplemented: true, ...result });
});
