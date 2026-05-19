import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { appLogQuerySchema } from '@/server/http/schemas/logs';
import { listAppLogsService } from '@/server/services/system-log.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = appLogQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listAppLogsService(ctx, query.data));
});
