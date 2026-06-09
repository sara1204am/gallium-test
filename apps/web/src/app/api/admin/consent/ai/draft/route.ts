import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { aiDraftSchema } from '@/server/http/schemas/consent';
import { aiDraftAgreement } from '@/server/services/consent-ai.service';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = aiDraftSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await aiDraftAgreement(ctx, parsed.data));
});
