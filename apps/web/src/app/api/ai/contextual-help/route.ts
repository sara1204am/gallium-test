import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { contextualHelpInputSchema } from '@/server/http/schemas/ai';
import { getContextualHelp } from '@/server/services/ai-contextual-help.service';
import { checkAiBudget } from '@/server/services/ai-budget.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.contextual-help'))) {
    return NextResponse.json({ error: { code: 'ai_feature_disabled' } }, { status: 403 });
  }

  await checkAiUserRate(claims.sub);
  await checkAiBudget(ctx);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = contextualHelpInputSchema.parse(raw);

  const result = await getContextualHelp(ctx, claims.roles, input);
  return json(result);
});
