// /api/admin/marketplace — list (GET) + publish new listing (POST).
import { withAuth } from '@/server/http/with-auth';
import { json, fromHttpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import {
  listMarketplaceQuerySchema,
  publishListingSchema,
} from '@/server/http/schemas/marketplace';
import { listMarketplace, publishListing } from '@/server/services/marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const { searchParams } = new URL(req.url);
  const parsed = listMarketplaceQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));
  const data = await listMarketplace(ctx, claims.roles, parsed.data);
  return json({ listings: data });
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = publishListingSchema.parse(raw);
  const result = await publishListing(ctx, claims.roles, input);
  return json(result, 201);
});
