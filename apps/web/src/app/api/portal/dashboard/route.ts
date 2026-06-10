import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getDashboardSummary } from '@/server/services/portal-dashboard.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth(async ({ ctx, claims }) => {
  const summary = await getDashboardSummary(ctx, claims.beneficiaryId);
  return json(summary);
}, { csrf: false });
