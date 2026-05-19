import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { markReadService } from '@/server/services/alert.service';

export const POST = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  await markReadService(ctx, id);
  return json({ ok: true });
});
