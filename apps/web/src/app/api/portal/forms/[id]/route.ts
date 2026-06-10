import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getAssignment } from '@/server/services/portal-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth<{ id: string }>(async ({ claims, params }) => {
  const result = await getAssignment(params.id, claims.beneficiaryId);
  return json(result);
}, { csrf: false });
