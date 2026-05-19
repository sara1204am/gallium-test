import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { addRoleSchema } from '@/server/http/schemas/admin-user';
import { assignRoleService } from '@/server/services/admin-user.service';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const body = await req.json().catch(() => null);
  const parsed = addRoleSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const updated = await assignRoleService(ctx, params.id, parsed.data.roleId);
  await ctx.redis.publish('acl:reload', '1');
  return json(updated, 201);
});
