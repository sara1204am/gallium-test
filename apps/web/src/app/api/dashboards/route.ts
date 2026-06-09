import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { dashboardCreateSchema } from '@/server/http/schemas/dashboard';
import {
  createDashboard,
  listDashboards,
} from '@/server/services/dashboard.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/dashboards — list the caller's dashboards, auto-provisioning the
// default "Overview" dashboard on first visit (never returns an empty list).
export const GET = withAuth(async ({ ctx, claims }) => {
  const dashboards = await listDashboards(ctx, claims.sub);
  return json({ dashboards });
}, { csrf: false });

// POST /api/dashboards — create a dashboard from a starter template.
export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = dashboardCreateSchema.parse(raw);
  const dashboard = await createDashboard(ctx, claims.sub, input);
  return json({ dashboard }, 201);
});
