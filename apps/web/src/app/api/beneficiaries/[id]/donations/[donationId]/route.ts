import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { deleteDonationService } from '@/server/services/donation.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string; donationId: string }>(async ({ ctx, params }) => {
  await deleteDonationService(ctx, params.id, params.donationId);
  return json({ ok: true });
});
