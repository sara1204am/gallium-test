import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { formStatusBreakdownChart } from '@/server/services/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  const data = await formStatusBreakdownChart(ctx);
  return json(data);
}, { csrf: false });
