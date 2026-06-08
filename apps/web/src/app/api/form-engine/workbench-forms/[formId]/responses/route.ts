/**
 * GET /api/form-engine/workbench-forms/[formId]/responses
 *
 * Admin response browser for a workbench form. With the `/forms` runtime UI
 * removed, this is the canonical surface for staff to review submissions.
 *
 * The workbench form is the authoring entity; submissions live against the
 * published `form_definition` row whose `slug` equals the workbench form's
 * stable `uid`. We resolve that link here so callers can pass either the
 * workbench-form id (canonical) or its uid (also accepted by the route param).
 *
 * Casbin layering:
 *   - L1 form-engine / read — caller must hold authoring-grade read.
 *   - L2 report:* read     — enforced inside `form.service.listResponses`
 *     (drafts are excluded server-side there).
 */

import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { listResponses } from '@/server/services/form.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const GET = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await enforceFe(claims.roles, 'read');

  // Resolve workbench-form → published form_definition. The workbench-form's
  // stable uid is the form_definition.slug (see publish.service.runtimeSlug).
  // We accept either the workbench-form id (canonical) or its uid here so the
  // detail panel can pass whichever it has on hand.
  const wb = await ctx.prisma.fe_workbench_form.findFirst({
    where: {
      OR: [{ id: params.formId }, { uid: params.formId }],
    },
    select: { id: true, uid: true },
  });
  if (!wb || !wb.uid) {
    // No uid → never published → no responses to surface.
    return json({ items: [], total: 0 });
  }
  const definition = await ctx.prisma.form_definition.findUnique({
    where: { slug: wb.uid },
    select: { id: true },
  });
  if (!definition) {
    // Workbench form has a uid but no runtime publish yet.
    return json({ items: [], total: 0 });
  }

  const search = req.nextUrl.searchParams;
  const limit = Math.min(100, Math.max(1, Number(search.get('limit') ?? 25)));
  const offset = Math.max(0, Number(search.get('offset') ?? 0));

  try {
    const result = await listResponses(ctx, claims.roles, definition.id, {
      limit,
      offset,
    });
    return json(result);
  } catch (e) {
    // Cleanly surface a 404 for a never-published form so the UI can render
    // an empty state without a forbidden flash.
    if (e instanceof NotFoundError) return json({ items: [], total: 0 });
    throw e;
  }
});
