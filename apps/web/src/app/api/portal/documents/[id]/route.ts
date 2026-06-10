import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import {
  getBeneficiaryDocument,
  deleteBeneficiaryDocument,
} from '@/server/services/portal-documents.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  const doc = await getBeneficiaryDocument(params.id, claims.beneficiaryId);
  // TODO (Phase 7): generate a pre-signed MinIO URL and redirect/return it.
  return json(doc);
}, { csrf: false });

export const DELETE = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  await deleteBeneficiaryDocument(params.id, claims.beneficiaryId);
  return json({ ok: true });
}, { csrf: true });
