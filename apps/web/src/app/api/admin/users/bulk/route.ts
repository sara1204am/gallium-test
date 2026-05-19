import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bulkAdminUserSchema } from '@/server/http/schemas/admin-user';
import { bulkAdminUserService } from '@/server/services/admin-user.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = bulkAdminUserSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const result = await bulkAdminUserService(ctx, parsed.data);
  return json(result);
});
