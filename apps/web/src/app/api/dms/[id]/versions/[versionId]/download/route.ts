import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getVersionDownloadUrl } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string; versionId: string }>(async ({ ctx, claims, params }) => {
  const { id, versionId } = params;
  const result = await getVersionDownloadUrl(ctx, claims.roles, id, versionId);
  return json(result);
});
