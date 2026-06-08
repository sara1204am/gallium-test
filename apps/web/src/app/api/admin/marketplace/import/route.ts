// POST /api/admin/marketplace/import — accept a .ga10form JSON payload.
// Creates a new form_definition (its `fields` carry per-field config inline) +
// form_marketplace listing in a single transaction.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { importListingSchema } from '@/server/http/schemas/marketplace';
import { importListing } from '@/server/services/marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = importListingSchema.parse(raw);
  const result = await importListing(ctx, claims.roles, input);
  return json(result, 201);
});
