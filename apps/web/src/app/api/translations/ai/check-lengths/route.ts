/**
 * POST /api/translations/ai/check-lengths — sync.
 * Walks all keys, compares lang ratios to base, returns issues.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { CheckLengthsService } from '@/server/services/translations/ai/check-lengths.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    // Lengths is sync + heuristic; works without AI key. Only `inferUiType`
    // sub-helper needs the AI model — the bulk `run` uses cached UI type when
    // available, defaults to "body".
    const out = await new CheckLengthsService(ctx).run();
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
