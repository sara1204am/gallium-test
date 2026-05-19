import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { confirmUpload } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await confirmUpload(ctx, claims.roles, claims.sub, id);
  return json(result);
});
