import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { alertBulkSchema } from '@/server/http/schemas/alert';
import { deleteAlertsService } from '@/server/services/alert.service';
import { requireAlertPermission } from '../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await requireAlertPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = alertBulkSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await deleteAlertsService(ctx, parsed.data.ids));
});
