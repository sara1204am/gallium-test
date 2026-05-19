import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getAlertService, deleteAlertService } from '@/server/services/alert.service';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await getAlertService(ctx, id));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  await deleteAlertService(ctx, id);
  return json({ ok: true });
});
