/**
 * GET /api/translations/ai-reports/[id] — full report (including results array).
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { AIReportsService } from '@/server/services/translations/ai-reports.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async ({ ctx, params }) => {
    const r = await new AIReportsService(ctx).get(params.id);
    return json(r);
  },
  { roles: ['admin', 'developer'], csrf: false },
);
