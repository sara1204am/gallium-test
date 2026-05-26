// POST /api/admin/standalone-forms/from-description — AI: generate a brand-new
// form_definition from a natural-language description and bind a standalone to
// it. Capability: ai.form-builder-nl.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { createFromDescriptionSchema } from '@/server/http/schemas/standalone-forms';
import { createFromDescription } from '@/server/services/standalone-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.form-builder-nl'))) {
    throw new ForbiddenError('ai_feature_disabled');
  }
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = createFromDescriptionSchema.parse(raw);
  const result = await createFromDescription(ctx, claims.roles, input);
  return json(result, 201);
});
