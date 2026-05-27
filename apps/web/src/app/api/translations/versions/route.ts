/**
 * GET /api/translations/versions — version timeline with sync status.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const items = await new VersionsService(ctx).listVersions();
    return json({ versions: items });
  },
  { roles: ['admin', 'developer'] },
);
