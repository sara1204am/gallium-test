/**
 * POST /api/translations/ai/validate
 * Sync. Returns a list of validation messages for the given key's values.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { AiValidateBody } from '@/server/http/schemas/translations';
import { ValidateService } from '@/server/services/translations/ai/validate.service';
import { checkAiConfigured } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const guard = checkAiConfigured();
    if (guard) return guard;
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AiValidateBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const out = await new ValidateService(ctx).validate(parsed.data);
    return json(out);
  },
  { roles: ['admin', 'developer'] },
);
