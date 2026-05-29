/**
 * GET /api/translations/versions/diff — diff between current draft state and
 * the latest PUBLISHED snapshot. Powers the publish dialog 3-card summary.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const diff = await new VersionsService(ctx).diffSummary();
    return json(diff);
  },
  { roles: ['admin', 'developer'] },
);
