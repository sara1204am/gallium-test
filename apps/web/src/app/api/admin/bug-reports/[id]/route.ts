import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportUpdateSchema } from '@/server/http/schemas/bug-reports';
import {
  getBugReportDetailService,
  updateBugReportFieldsService,
} from '@/server/services/bug-report.service';
import { requireBugReportPermission } from '../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const result = await getBugReportDetailService(ctx, params.id);
  return json(result);
}, { csrf: false });

export const PATCH = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = bugReportUpdateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const updated = await updateBugReportFieldsService(ctx, {
    id: params.id,
    userId: claims.sub,
    status: parsed.data.status,
    priority: parsed.data.priority,
    duplicateOf: parsed.data.duplicateOf ?? undefined,
  });
  return json(updated);
});
