import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { toggleBeneficiaryFavorite } from '@/server/services/portal-library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  const result = await toggleBeneficiaryFavorite(claims.beneficiaryId, params.id);
  return json(result);
}, { csrf: true });
