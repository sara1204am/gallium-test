/**
 * POST /api/translations/ai/detect-shared
 * Enqueue the detect-shared job. Results land in Redis
 * `tm:shared-candidates:<batchId>` and surface via a SHARED_SUGGESTION
 * notification.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { DetectSharedService } from '@/server/services/translations/ai/detect-shared.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const out = await new DetectSharedService(ctx).enqueue();
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
