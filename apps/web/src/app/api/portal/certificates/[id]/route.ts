import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getBeneficiaryCertificate } from '@/server/services/portal-certificates.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// TODO (Phase 7): generate a signed PDF or DMS pre-signed URL and return it.
export const GET = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  const cert = await getBeneficiaryCertificate(params.id, claims.beneficiaryId);
  return json(cert);
}, { csrf: false });
