import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { removeOfficeService } from '@/server/services/admin-user.service';

export const DELETE = withAuth<{ id: string; officeId: string }>(async ({ ctx, params }) => {
  await removeOfficeService(ctx, params.id, params.officeId);
  return json({ ok: true });
});
