// Per-user Global AI Assistant settings.
//   GET  /api/ai/settings  → current user's settings (apiKey never returned)
//   PUT  /api/ai/settings  → upsert (CSRF-guarded by withAuth)

import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { userAiSettingsPutSchema } from '@/server/http/schemas/user-ai-settings';
import { getUserAiSettings, saveUserAiSettings } from '@/server/ai/user-settings';

export const GET = withAuth(async ({ ctx, claims }) => {
  return json(await getUserAiSettings(ctx.prisma, claims.sub));
});

export const PUT = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = userAiSettingsPutSchema.parse(raw);
  return json(await saveUserAiSettings(ctx.prisma, claims.sub, body));
});
