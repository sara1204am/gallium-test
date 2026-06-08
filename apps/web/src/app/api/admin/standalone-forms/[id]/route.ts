// GET /api/admin/standalone-forms/[id] — standalone detail + placements + tokens.
// POST /api/admin/standalone-forms/[id] — add a placement.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { addPlacementSchema } from '@/server/http/schemas/standalone-forms';
import { addPlacement, getStandalone } from '@/server/services/standalone-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  return json(await getStandalone(ctx, claims.roles, id));
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = addPlacementSchema.parse(raw);
  return json(await addPlacement(ctx, claims.roles, id, input), 201);
});
