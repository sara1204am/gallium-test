import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { revokeApiKey } from '@/server/services/report-api-key.service';
import { requireApiKeyAdmin } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string }>(async ({ params, claims }) => {
  // P1-3: fine-grained ACL (report:apikey admin). Replaces the broken coarse
  // `roles: ['role:admin']` gate (claims.roles are unprefixed).
  await requireApiKeyAdmin({ userId: claims.sub, roles: claims.roles });

  const { id } = await params;
  await revokeApiKey(id, claims.sub);
  return json({ revoked: true });
}, { csrf: true });
