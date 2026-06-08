/**
 * POST /api/translations/history/:id/revert — writes an inverse value (the
 * old `previousValue`) as DRAFT and appends a REVERT history row.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { HistoryService } from '@/server/services/translations/history.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const POST = withAuth<Params>(
  async ({ ctx, params }) => {
    const row = await new HistoryService(ctx).revert(params.id);
    return json(row);
  },
  { roles: ['admin', 'developer'] },
);
