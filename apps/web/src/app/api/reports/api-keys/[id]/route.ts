import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { revokeApiKey } from '@/server/services/report-api-key.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string }>(async ({ params, claims }) => {
  const { id } = await params;
  await revokeApiKey(id, claims.sub);
  return json({ revoked: true });
}, { csrf: true, roles: ['role:admin'] });
