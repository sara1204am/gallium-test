// /api/admin/forms/[entity] — form-builder admin surface.
// GET returns the full form state (definition + field configs + relations).
// PATCH updates the field array and snapshots the previous version into history.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { updateFormSchema } from '@/server/http/schemas/form-builder';
import { getFormBuilderState, updateForm } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ entity: string }>(async ({ ctx, claims, params }) => {
  const data = await getFormBuilderState(ctx, claims.roles, params.entity);
  return json(data);
}, { csrf: false });

export const PATCH = withAuth<{ entity: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = updateFormSchema.parse(raw);
  const result = await updateForm(ctx, claims.roles, params.entity, input);
  return json(result);
});
