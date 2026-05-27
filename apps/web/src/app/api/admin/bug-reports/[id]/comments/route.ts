import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportCommentCreateSchema } from '@/server/http/schemas/bug-reports';
import {
  addCommentService,
  listCommentsService,
} from '@/server/services/bug-report.service';
import { requireBugReportPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const comments = await listCommentsService(ctx, params.id);
  return json({ comments });
}, { csrf: false });

export const POST = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await requireBugReportPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = bugReportCommentCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  const comment = await addCommentService(ctx, {
    id: params.id,
    userId: claims.sub,
    content: parsed.data.content,
  });
  return json(comment, 201);
});
