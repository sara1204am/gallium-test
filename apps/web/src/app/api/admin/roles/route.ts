import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listRolesService } from '@/server/services/admin-user.service';

export const GET = withAuth(async ({ ctx }) => {
  const roles = await listRolesService(ctx);
  return json(roles);
});
