// GET /api/admin/health/sync — sync telemetry health panel (TELE-003).
//
// Admin-only. Aggregates the last 24h of sync_telemetry_event into per-entity
// counters, top conflicts, dead-op totals, the parent-drop cascade metric, and
// connectivity transitions. Powers /admin/health/sync.
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getSyncHealthPanel } from '@/server/services/telemetry.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const panel = await getSyncHealthPanel(ctx);
    return json(panel);
  },
  { roles: ['admin', 'super_admin'], csrf: false },
);
