import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { systemLogQuerySchema } from '@/server/http/schemas/logs';
import { listSystemLogsService } from '@/server/services/system-log.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = systemLogQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listSystemLogsService(ctx, query.data));
});
