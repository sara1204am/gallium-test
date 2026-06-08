/**
 * GET /api/translations/versions/:id — full version row including snapshot.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const GET = withAuth<Params>(
  async ({ ctx, params }) => {
    const row = await new VersionsService(ctx).getById(params.id);
    return json(row);
  },
  { roles: ['admin', 'developer'] },
);
