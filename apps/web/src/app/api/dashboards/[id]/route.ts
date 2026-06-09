import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { dashboardPatchSchema } from '@/server/http/schemas/dashboard';
import {
  deleteDashboard,
  getDashboard,
  updateDashboard,
} from '@/server/services/dashboard.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/dashboards/:id — detail (ownership-checked; 404 if not owned).
export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const dashboard = await getDashboard(ctx, claims.sub, params.id);
  return json({ dashboard });
}, { csrf: false });

// PATCH /api/dashboards/:id — autosave partial update (name/icon/config/layout).
export const PATCH = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = dashboardPatchSchema.parse(raw);
  const dashboard = await updateDashboard(ctx, claims.sub, params.id, input);
  return json({ dashboard });
});

// DELETE /api/dashboards/:id — soft delete; rejects the default dashboard.
export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const result = await deleteDashboard(ctx, claims.sub, params.id);
  return json(result);
});
