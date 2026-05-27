/**
 * POST /api/translations/ai/explain-key/[id] — sync. Ephemeral output.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { ExplainKeyService } from '@/server/services/translations/ai/explain-key.service';
import { checkAiConfigured } from '../../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async ({ ctx, params }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const keyId = params?.id;
    if (typeof keyId !== 'string') return error(400, 'invalid_key_id');
    const out = await new ExplainKeyService(ctx).explain({ keyId });
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
