import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { markAllReadService } from '@/server/services/notification.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ ctx, claims }) => {
  const result = await markAllReadService(ctx, claims.sub);
  return json(result);
});
