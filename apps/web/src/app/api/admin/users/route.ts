import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { userListQuerySchema, directUserCreateSchema } from '@/server/http/schemas/admin-user';
import { listUsersService, createUserDirectService } from '@/server/services/admin-user.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = userListQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());

  const result = await listUsersService(ctx, query.data);
  return json(result);
}, { csrf: false });

/** POST /api/admin/users — direct user creation (no invite email). */
export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = directUserCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const user = await createUserDirectService(ctx, parsed.data);
  return json(user, 201);
});
