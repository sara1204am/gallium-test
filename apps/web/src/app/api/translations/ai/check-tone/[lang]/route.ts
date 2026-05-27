/**
 * POST /api/translations/ai/check-tone/[lang] — enqueue tone job for `lang`.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { CheckToneService } from '@/server/services/translations/ai/check-tone.service';
import { AiCheckToneParams } from '@/server/http/schemas/translations';
import { checkAiConfigured } from '../../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ lang: string }>(
  async ({ ctx, params }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const parsed = AiCheckToneParams.safeParse(params);
    if (!parsed.success) return error(400, 'invalid_lang');
    const out = await new CheckToneService(ctx).enqueue(parsed.data.lang);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
