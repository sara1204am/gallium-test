import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getDownloadUrl } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await getDownloadUrl(ctx, claims.roles, id);
  return json(result);
});
