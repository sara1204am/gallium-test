import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { relationshipCreateSchema } from '@/server/http/schemas/address-book';
import { listContactRelationships, addRelationship } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const relationships = await listContactRelationships(ctx, claims.roles, id);
  return json(relationships);
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = relationshipCreateSchema.parse(raw);
  const rel = await addRelationship(ctx, claims.roles, id, input);
  return json(rel, 201);
});
