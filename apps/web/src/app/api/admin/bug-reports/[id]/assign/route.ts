import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportAssignSchema } from '@/server/http/schemas/bug-reports';
import { assignBugService } from '@/server/services/bug-report.service';
import { requireBugReportPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const POST = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = bugReportAssignSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const assignment = await assignBugService(ctx, {
    id: params.id,
    email: parsed.data.assigneeEmail,
    name: parsed.data.assigneeName,
    assignedById: claims.sub,
  });
  return json(assignment, 201);
});
