import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { auditLogQuerySchema } from '@/server/http/schemas/logs';
import { listAuditLogsService } from '@/server/services/system-log.service';

// List: parse the query (cursor/limit/sort/search/filter + userId/logType/from/to);
// the service translates filter groups server-side.
//
// Auth: wrapped in `withAuth` (read-only GET, so CSRF is disabled). This is the
// same composition `withListHandler` applies internally — spelled out here so the
// route's auth boundary is explicit at the handler. `log:*` read is further
// enforced inside the service (audit is read-only, no office scope).
export const GET = withAuth(
  async ({ req, ctx }) => {
    const raw = Object.fromEntries(req.nextUrl.searchParams);
    const query = auditLogQuerySchema.parse(raw);
    const result = await listAuditLogsService(ctx, query);
    return json(result);
  },
  { csrf: false },
);
