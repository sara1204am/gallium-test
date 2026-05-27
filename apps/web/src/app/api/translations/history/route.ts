/**
 * GET /api/translations/history — paginated change log with filters.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { HistoryService } from '@/server/services/translations/history.service';
import { ListHistoryQuery } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ req, ctx }) => {
    const parsed = ListHistoryQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return error(400, 'invalid_query', parsed.error.flatten());
    const result = await new HistoryService(ctx).list(parsed.data);
    return json(result);
  },
  { roles: ['admin', 'developer'] },
);
