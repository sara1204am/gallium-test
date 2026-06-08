import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { explainRowInputSchema } from '@/server/http/schemas/databrowser-ai';
import { explainRow } from '@/server/services/ai-databrowser.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.databrowser'))) {
    throw new ForbiddenError('AI feature disabled');
  }
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = explainRowInputSchema.parse(raw);
  const result = await explainRow(ctx, claims.roles, {
    module: input.module,
    language: input.language,
    fields: input.allowedFields,
    row: input.row,
  });
  return json(result);
});
