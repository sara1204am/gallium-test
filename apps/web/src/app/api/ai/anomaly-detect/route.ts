import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { anomalyDetectInputSchema } from '@/server/http/schemas/ai';
import { detectAnomalies } from '@/server/services/ai-anomaly.service';
import { checkAiBudget } from '@/server/services/ai-budget.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.form-assistant'))) {
    return NextResponse.json({ error: { code: 'ai_feature_disabled' } }, { status: 403 });
  }

  await checkAiUserRate(claims.sub);
  await checkAiBudget(ctx);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = anomalyDetectInputSchema.parse(raw);

  const result = await detectAnomalies(ctx, claims.roles, input);
  return json(result);
});
