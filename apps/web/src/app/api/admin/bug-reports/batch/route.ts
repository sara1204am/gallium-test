import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportBatchUpdateSchema } from '@/server/http/schemas/bug-reports';
import { batchUpdateStatusService } from '@/server/services/bug-report.service';
import { requireBugReportPermission } from '../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth(async ({ req, ctx, claims }) => {
  await requireBugReportPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = bugReportBatchUpdateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const result = await batchUpdateStatusService(ctx, {
    ids: parsed.data.ids,
    status: parsed.data.status,
    userId: claims.sub,
  });
  return json(result);
});
