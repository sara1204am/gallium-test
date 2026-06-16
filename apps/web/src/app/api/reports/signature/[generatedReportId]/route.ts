import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getSignatureView } from '@/server/services/report-generated.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ generatedReportId: string }>(async ({ params, claims }) => {
  const { generatedReportId } = await params;
  const view = await getSignatureView(generatedReportId, { userId: claims.sub, roles: claims.roles });
  return json(view);
}, { csrf: false });
