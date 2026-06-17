import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { donationCreateSchema } from '@/server/http/schemas/donation';
import { createDonationService, listDonationsService } from '@/server/services/donation.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listDonationsService(ctx, params.id) }),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = donationCreateSchema.parse(raw);
  return json(await createDonationService(ctx, params.id, input), 201);
});
