import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { autoSuggestInputSchema } from '@/server/http/schemas/ai';
import { autoSuggest } from '@/server/services/ai.service';
import { checkAiBudget } from '@/server/services/ai-budget.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);
  await checkAiBudget(ctx);

  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = autoSuggestInputSchema.parse(raw);

  const result = await autoSuggest(ctx, claims.roles, input);
  // Surface a generic error code; the provider-specific message is in logs.
  return json(result);
});
