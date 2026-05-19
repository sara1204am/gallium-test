// /api/admin/forms/[entity]/fields/[field]/config — per-field block config.
// GET returns the saved FieldBlocks (or empty {} if none).
// PUT replaces it after server-side DSL validation + cycle check.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { saveFieldConfigSchema } from '@/server/http/schemas/form-builder';
import { getFieldConfig, saveFieldConfig } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ entity: string; field: string }>(async ({ ctx, claims, params }) => {
  const data = await getFieldConfig(ctx, claims.roles, params.entity, params.field);
  return json(data);
}, { csrf: false });

export const PUT = withAuth<{ entity: string; field: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = saveFieldConfigSchema.parse(raw);
  const result = await saveFieldConfig(ctx, claims.roles, params.entity, params.field, input);
  return json(result);
});
