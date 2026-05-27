/**
 * POST /api/translations/ai/suggest-namespace — sync.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiSuggestNamespaceBody } from '@/server/http/schemas/translations';
import { SuggestNamespaceService } from '@/server/services/translations/ai/suggest-namespace.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiSuggestNamespaceBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await new SuggestNamespaceService(ctx).suggest(parsed.data);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
