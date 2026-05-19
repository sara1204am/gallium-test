// POST /api/admin/marketplace/[id]/assign — create or update an assignment.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { assignListingSchema } from '@/server/http/schemas/marketplace';
import { assignListing } from '@/server/services/marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = assignListingSchema.parse(raw);
  return json(await assignListing(ctx, claims.roles, params.id, input));
});
