/**
 * POST /api/translations/versions/:id/retry-sync — re-enqueue the BullMQ
 * `post-publish-sync` job for a FAILED version.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const POST = withAuth<Params>(
  async ({ ctx, params }) => {
    const result = await new VersionsService(ctx).retrySync(params.id);
    return json(result);
  },
  { roles: ['admin', 'developer'] },
);
