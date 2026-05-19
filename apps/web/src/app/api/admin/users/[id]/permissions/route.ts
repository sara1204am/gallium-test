import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { userPermissionsUpdateSchema } from '@/server/http/schemas/admin-user';
import {
  getUserPermissionsService,
  updateUserPermissionsService,
} from '@/server/services/admin-user.service';

/** GET /api/admin/users/:id/permissions — list all per-user Casbin overrides. */
export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const permissions = await getUserPermissionsService(ctx, params.id);
  return json(permissions);
}, { csrf: false });

/**
 * PUT /api/admin/users/:id/permissions — replace per-user Casbin overrides.
 *
 * Body: { permissions: Array<{ resource, action, effect: 'grant'|'deny'|'none' }> }
 * effect='none' removes any existing row for that resource+action pair.
 * deny always beats role-allows and user-grants at enforcement time.
 */
export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const body = await req.json().catch(() => null);
  const parsed = userPermissionsUpdateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const updated = await updateUserPermissionsService(ctx, params.id, parsed.data);
  return json(updated);
});
