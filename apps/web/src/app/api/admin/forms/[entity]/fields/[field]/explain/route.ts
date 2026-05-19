// POST /api/admin/forms/[entity]/fields/[field]/explain
// AI generates and persists help text for the explanation block.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { generateExplainSchema } from '@/server/http/schemas/form-builder';
import { generateFieldExplanation } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ entity: string; field: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => ({}));
  const input = generateExplainSchema.parse(raw);
  const result = await generateFieldExplanation(ctx, claims.roles, params.entity, params.field, input);
  return json(result);
});
