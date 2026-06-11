import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { closeOwnTicket } from '@/server/services/portal-help.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await closeOwnTicket(ctx, params.id, claims.beneficiaryId);
  return json({ ok: true });
});
