import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getBeneficiaryLibraryItem } from '@/server/services/portal-library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  const item = await getBeneficiaryLibraryItem(params.id, claims.beneficiaryId);
  return json(item);
}, { csrf: false });
