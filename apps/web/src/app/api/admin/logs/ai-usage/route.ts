import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { aiUsageLogQuerySchema } from '@/server/http/schemas/logs';
import { listAiUsageLogsService } from '@/server/services/monitoring-log.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = aiUsageLogQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listAiUsageLogsService(ctx, query.data));
});
