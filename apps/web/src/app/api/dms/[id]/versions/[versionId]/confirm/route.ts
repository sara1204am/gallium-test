import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { confirmVersionUpload } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; versionId: string }>(async ({ ctx, claims, params }) => {
  const { id, versionId } = params;
  const result = await confirmVersionUpload(ctx, claims.roles, claims.sub, id, versionId);
  return json(result);
});
