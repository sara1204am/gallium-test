/**
 * GET /api/translations/ai-reports — latest report per checkType (one row each).
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { AIReportsService } from '@/server/services/translations/ai-reports.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const reports = await new AIReportsService(ctx).listLatest();
    return json({ reports });
  },
  { roles: ['admin', 'developer'], csrf: false },
);
