/**
 * POST /api/translations/ai/suggest
 * Sync. Returns 3 alternative translations: formal / neutral / colloquial.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiSuggestBody } from '@/server/http/schemas/translations';
import { SuggestService } from '@/server/services/translations/ai/suggest.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiSuggestBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await new SuggestService(ctx).suggest(parsed.data);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
