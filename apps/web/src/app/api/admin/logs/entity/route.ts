import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { entityAuditLogQuerySchema } from '@/server/http/schemas/logs';
import { listEntityLogsService } from '@/server/services/entity-log.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = entityAuditLogQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listEntityLogsService(ctx, query.data));
}, { csrf: false, roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] });
