import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { duplicateDashboard } from '@/server/services/dashboard.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/dashboards/:id/duplicate — deep-copy an owned dashboard.
export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const dashboard = await duplicateDashboard(ctx, claims.sub, params.id);
  return json({ dashboard }, 201);
});
