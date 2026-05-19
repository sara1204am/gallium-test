import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { clarifyInputSchema } from '@/server/http/schemas/support-bot';
import { getClarifyingQuestions } from '@/server/services/ai-support-bot.service';
import { checkAiBudget } from '@/server/services/ai-budget.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.support-bot'))) {
    return NextResponse.json({ error: { code: 'ai_feature_disabled' } }, { status: 403 });
  }

  await checkAiUserRate(claims.sub);
  await checkAiBudget(ctx);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = clarifyInputSchema.parse(raw);

  try {
    const result = await getClarifyingQuestions(ctx, claims.roles, input);
    return json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'internal';
    const isUpstream = /openai|anthropic|model|api key/i.test(message);
    ctx.logger.error({ err: e }, 'POST /api/support-bot/clarify: unexpected error');
    return NextResponse.json(
      { error: { code: isUpstream ? 'ai_upstream' : 'internal' } },
      { status: isUpstream ? 502 : 500 },
    );
  }
});
