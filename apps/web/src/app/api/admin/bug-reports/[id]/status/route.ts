import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { BugReportStatusSchema } from '@/server/http/schemas/bug-reports';
import { updateStatusService } from '@/server/services/bug-report.service';
import { requireBugReportPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

const bodySchema = z
  .object({
    status: BugReportStatusSchema,
    adminNote: z.string().max(2000).optional(),
  })
  .strict();

export const PATCH = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const updated = await updateStatusService(ctx, {
    id: params.id,
    userId: claims.sub,
    newStatus: parsed.data.status,
    adminNote: parsed.data.adminNote,
  });
  return json(updated);
});
