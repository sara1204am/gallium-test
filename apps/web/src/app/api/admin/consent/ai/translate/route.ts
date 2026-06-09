import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { aiTranslateSchema } from '@/server/http/schemas/consent';
import { aiTranslateContent } from '@/server/services/consent-ai.service';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = aiTranslateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await aiTranslateContent(ctx, parsed.data));
});
