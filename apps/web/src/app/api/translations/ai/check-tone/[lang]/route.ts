/**
 * GET /api/translations/ai/check-tone/[lang] — read the latest tone result
 *     from the Redis tone cache (written by the `check-tone` worker job).
 *     Surfaces results directly to `ToneConsistencyDialog` without a historical
 *     report row (the `translation_ai_report` model was removed).
 *
 * This is a CACHE READ, not an AI call — the tone *trigger* (POST) now lives in
 * the unified `POST /api/translations/ai/jobs` (`{ kind: 'check-tone', lang }`).
 * Kept as a thin standalone GET because it has no AI-call semantics.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiCheckToneParams } from '@/server/http/schemas/translations';
import { getToneCache } from '@/server/services/translations/ai/bulk-review-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ lang: string }>(
  async ({ ctx, params }) => {
    const parsed = AiCheckToneParams.safeParse(params);
    if (!parsed.success) return error(400, 'invalid_lang');
    const tone = await getToneCache(ctx.redis, parsed.data.lang);
    return json({ tone });
  },
  { roles: ['admin', 'developer'] },
);
