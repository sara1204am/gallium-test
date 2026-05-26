/**
 * POST /api/form-engine/ai/suggest-fields
 *
 * P-FE-4 — Suggest common fields (with confidence) for the form being edited.
 * Drives the editor toolbar "Suggest fields" action. The editor passes its
 * current field list; the AI proposes additional standard fields.
 *
 * Casbin: form-engine / author · Capability: ai.form-builder-nl
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiSuggestFieldsBody } from '@/server/http/schemas/form-engine-ai';
import { suggestCommonFields } from '@/server/services/form-engine/ai.service';
import { gateFeAi } from '../_helpers/fe-ai-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await gateFeAi(ctx, claims.roles);
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = aiSuggestFieldsBody.parse(raw);

  // The editor works on a single form; the P-FE-4 prompt expects a set of
  // forms, so wrap the current form as the only entry. The model still returns
  // `suggestedCommonFields` (key/label/type/confidence) the dialog renders.
  const result = await suggestCommonFields(ctx, {
    forms: [
      {
        formId: 'current',
        title: body.title ?? 'Untitled form',
        fields: body.formFields,
      },
    ],
    languages: body.languages,
  });
  return json(result);
});
