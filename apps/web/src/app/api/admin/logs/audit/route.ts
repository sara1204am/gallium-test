import { withListHandler } from '@/server/http/list-handler';
import { auditLogQuerySchema } from '@/server/http/schemas/logs';
import { listAuditLogsService } from '@/server/services/system-log.service';

// List: shared toolkit wrapper parses the query (cursor/limit/sort/search/filter
// + userId/logType/from/to); the service translates filter groups server-side.
// Auth: `log:*` read is enforced inside the service (audit is read-only, no office scope).
export const GET = withListHandler(auditLogQuerySchema, listAuditLogsService);
