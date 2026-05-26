/**
 * POST /api/form-engine/ai/generate-schema
 *
 * P-FE-8 — Generate a list of form fields from a free-text description. Drives
 * the editor toolbar "Generate from prompt" action. Returns `FieldElement[]`
 * additions (validators-nested) ready to append to the schema.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiGenerateSchemaBody } from '@/server/http/schemas/form-engine-ai';
import { generateSchema } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiGenerateSchemaBody.parse(raw);
  const result = await generateSchema(ctx, {
    description: body.description,
    languages: body.languages,
  });
  return json(result);
});
