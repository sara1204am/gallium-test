// REQ-19: GET /api/form-engine/analytics/[formId] — aggregate stats for the
// response browser's Analytics tab. Same shape feeds the Report Designer
// datasource (see `apps/web/src/lib/api/report-designer.ts`).

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { getFormAnalytics } from '@/server/services/form-engine/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ formId: string }>(async ({ ctx, params }) => {
  const { formId } = params;

  // Same scope check as the resolver: read-access on the form gates analytics.
  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: formId },
    select: { slug: true, relations: { select: { casbinScope: true }, take: 1 } },
  });
  if (form) {
    const scope = form.relations[0]?.casbinScope ?? `form:${form.slug}`;
    const allowed = await enforce(ctx.user?.roles ?? [], scope, 'read');
    if (!allowed) throw new ForbiddenError('form_access_denied');
  }
  return json(await getFormAnalytics(ctx, formId));
});
