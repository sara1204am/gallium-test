import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { orgListQuerySchema } from '@/server/http/schemas/organization';
import { donationItemCreateSchema } from '@/server/http/schemas/donation';
import { createDonationItemService, listDonationItemsService } from '@/server/services/donation-item.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = orgListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await listDonationItemsService(ctx, query));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = donationItemCreateSchema.parse(raw);
  return json(await createDonationItemService(ctx, input), 201);
});
