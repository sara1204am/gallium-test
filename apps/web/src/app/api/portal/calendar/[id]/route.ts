import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getBeneficiaryEvent } from '@/server/services/portal-calendar.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  const event = await getBeneficiaryEvent(params.id, claims.beneficiaryId);
  return json(event);
}, { csrf: false });
