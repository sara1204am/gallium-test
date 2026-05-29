/**
 * POST /api/translations/versions/:id/restore — copy version snapshot → DRAFT
 * values, then user must publish to make it effective.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const POST = withAuth<Params>(
  async ({ ctx, params }) => {
    const version = await new VersionsService(ctx).restore(params.id);
    return json(version);
  },
  { roles: ['admin', 'developer'] },
);
