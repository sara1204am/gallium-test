/**
 * POST /api/translations/ai/check-placeholders — enqueue job.
 * GET  /api/translations/ai/check-placeholders — return latest report.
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

export const GET = withAuth(
  async ({ ctx }) => {
    const report = await new CheckPlaceholdersService(ctx).latestReport();
    return json({ report });
  },
  { roles: ['admin', 'developer'] },
);
