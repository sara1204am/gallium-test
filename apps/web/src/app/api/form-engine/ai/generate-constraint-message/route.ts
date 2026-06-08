/**
 * POST /api/form-engine/ai/generate-constraint-message
 *
 * P-FE-6 — Generate a multilingual, user-friendly constraint error message
 * from an XLSForm constraint expression. Drives the "Generate message" button
 * under the constraint-message editor in the field-detail Validation tab.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiConstraintMessageBody } from '@/server/http/schemas/form-engine-ai';
import { generateConstraintMessage } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiConstraintMessageBody.parse(raw);
  const result = await generateConstraintMessage(ctx, {
    constraint: body.constraint,
    field: body.field,
    languages: body.languages,
  });
  return json(result);
});
