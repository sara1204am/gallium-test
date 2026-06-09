import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getTicketDetail } from '@/server/services/portal-help.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const ticket = await getTicketDetail(ctx, params.id, claims.beneficiaryId);
  return json({ ticket });
}, { csrf: false });
