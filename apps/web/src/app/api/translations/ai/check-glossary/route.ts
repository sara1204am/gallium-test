/**
 * POST /api/translations/ai/check-glossary — sync.
 * Returns deviations from mandatory glossary entries; empty when no entries.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { CheckGlossaryService } from '@/server/services/translations/ai/check-glossary.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const out = await new CheckGlossaryService(ctx).run();
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
