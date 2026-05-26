/**
 * POST /api/form-engine/ai/generate-expression
 *
 * P-FE-5 — Generate an XLSForm `${ref}` expression from a natural-language
 * description (constraint / relevant / calculation). Drives the "Suggest with
 * AI" button next to each expression input in the field-detail Validation tab.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiGenerateExpressionBody } from '@/server/http/schemas/form-engine-ai';
import { generateExpression } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiGenerateExpressionBody.parse(raw);
  const result = await generateExpression(ctx, {
    description: body.description,
    expressionType: body.expressionType,
    targetField: body.targetField,
    otherFields: body.otherFields,
  });
  return json(result);
});
