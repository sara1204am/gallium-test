import { withAuth } from '@/server/http/with-auth';
import { withListHandler } from '@/server/http/list-handler';
import { json, error } from '@/server/http/response';
import { userListQuerySchema, directUserCreateSchema } from '@/server/http/schemas/admin-user';
import { listUsersService, createUserDirectService } from '@/server/services/admin-user.service';

// List: shared toolkit wrapper parses the query (cursor/limit/sort/search/filter
// + status); the service translates filter groups server-side.
export const GET = withListHandler(userListQuerySchema, listUsersService);

/** POST /api/admin/users — direct user creation (no invite email). */
export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = directUserCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const user = await createUserDirectService(ctx, parsed.data);
  return json(user, 201);
});
