/**
 * POST /api/translations/ai/generate-one
 * Synchronous single-tab generation used by the EditPanel "Generate with AI"
 * button. Persists the result as DRAFT with AI_GENERATED history.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiGenerateOneBody } from '@/server/http/schemas/translations';
import { GenerateService } from '@/server/services/translations/ai/generate.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiGenerateOneBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await new GenerateService(ctx).generateOneSync({
      keyId: parsed.data.keyId,
      targetLang: parsed.data.targetLang,
    });
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
