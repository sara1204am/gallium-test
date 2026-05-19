import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { restoreDocument } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await restoreDocument(ctx, claims.roles, id);
  return json(result);
});
