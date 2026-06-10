/**
 * POST /api/translations/ai/check-placeholders — enqueue job.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { CheckPlaceholdersService } from '@/server/services/translations/ai/check-placeholders.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const out = await new CheckPlaceholdersService(ctx).enqueue();
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
