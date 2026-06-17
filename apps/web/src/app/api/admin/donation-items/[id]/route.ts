import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { donationItemUpdateSchema } from '@/server/http/schemas/donation';
import {
  deleteDonationItemService,
  getDonationItemService,
  updateDonationItemService,
} from '@/server/services/donation-item.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => json(await getDonationItemService(ctx, params.id)));

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = donationItemUpdateSchema.parse(raw);
  return json(await updateDonationItemService(ctx, params.id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteDonationItemService(ctx, params.id);
  return json({ ok: true });
});
