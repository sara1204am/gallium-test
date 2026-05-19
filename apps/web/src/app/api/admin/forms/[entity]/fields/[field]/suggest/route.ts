// POST /api/admin/forms/[entity]/fields/[field]/suggest — AI rule generator.
// Returns DSL the server has already parsed and confirmed well-formed. The UI
// can present it verbatim to the author for accept/edit.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { suggestBlockSchema } from '@/server/http/schemas/form-builder';
import { suggestFieldBlock } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ entity: string; field: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = suggestBlockSchema.parse(raw);
  const result = await suggestFieldBlock(ctx, claims.roles, params.entity, params.field, input);
  return json(result);
});
