import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { markReadService } from '@/server/services/notification.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await markReadService(ctx, claims.sub, id);
  return json(result);
});
