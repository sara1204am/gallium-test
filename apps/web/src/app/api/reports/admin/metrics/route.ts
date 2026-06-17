import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getReportMetrics } from '@/server/services/report-metrics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  const metrics = await getReportMetrics();
  return json(metrics);
}, { csrf: false, roles: ['admin', 'superadmin'] });
