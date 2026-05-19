import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { removeRoleService } from '@/server/services/admin-user.service';

export const DELETE = withAuth<{ id: string; roleId: string }>(async ({ ctx, params }) => {
  await removeRoleService(ctx, params.id, params.roleId);
  await ctx.redis.publish('acl:reload', '1');
  return json({ ok: true });
});
