/**
 * POST /api/form-engine/ai/translate-text
 *
 * P-FE-3 — Single-string translate (light, synchronous). Drives the catalogs
 * "Translate all" action (one call per missing label) and quick-translate
 * buttons in the editor.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiTranslateTextBody } from '@/server/http/schemas/form-engine-ai';
import { translateText } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiTranslateTextBody.parse(raw);
  const result = await translateText(ctx, {
    text: body.text,
    sourceLanguage: body.sourceLanguage,
    targetLanguages: body.targetLanguages,
    context: body.context,
  });
  return json(result);
});
