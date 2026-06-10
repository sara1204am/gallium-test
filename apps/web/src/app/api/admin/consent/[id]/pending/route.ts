import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listPendingService } from '@/server/services/consent.service';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await listPendingService(ctx, id));
});
