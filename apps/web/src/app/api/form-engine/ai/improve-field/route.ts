/**
 * POST /api/form-engine/ai/improve-field
 *
 * P-FE-7 — Improve a field per an instruction (field-detail header "Improve
 * with AI"). A single- or multi-turn conversation scoped to one field; returns
 * a natural-language message + an optional one-click `patch`.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiImproveFieldBody } from '@/server/http/schemas/form-engine-ai';
import { fieldConversation } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiImproveFieldBody.parse(raw);
  const result = await fieldConversation(ctx, {
    field: body.field,
    formFields: body.formFields,
    messages: body.messages,
    languages: body.languages,
  });
  return json(result);
});
