import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { auditLogQuerySchema } from '@/server/http/schemas/logs';
import { listAuditLogsService } from '@/server/services/system-log.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = auditLogQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listAuditLogsService(ctx, query.data));
});
