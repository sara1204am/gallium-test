/**
 * POST /api/form-engine/ai/translate
 *
 * P-FE-2 — Enqueue the heavy AI schema-translation job for a workbench form.
 * Translates all field labels / section titles / option labels into the target
 * languages (defaults to the project languages minus the source). The worker
 * streams progress over `form-engine:translate:*` WS events; the result arrives
 * as `form-engine:translate:done` (full translation map) or `:error`.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiTranslateSchemaBody } from '@/server/http/schemas/form-engine-ai';
import { enqueueTranslate } from '@/server/services/form-engine/ingest.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiTranslateSchemaBody.parse(raw);
  const result = await enqueueTranslate(ctx, {
    workbenchFormId: body.workbenchFormId,
    targetLanguages: body.targetLanguages,
    sourceLanguage: body.sourceLanguage,
    formContext: body.formContext,
  });
  return json(result, 202);
});
