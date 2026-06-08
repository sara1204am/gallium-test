/**
 * POST /api/translations/ai/merge-suggest
 * Sync. Find likely near-duplicate keyPaths between incoming-import and existing.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiMergeSuggestBody } from '@/server/http/schemas/translations';
import { MergeSuggestService } from '@/server/services/translations/ai/merge-suggest.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiMergeSuggestBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await new MergeSuggestService(ctx).suggest({ incoming: parsed.data.incoming });
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
