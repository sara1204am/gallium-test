import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getLatestAiInsight } from '@/server/services/ai-insights.service';

export const GET = withAuth(async ({ ctx }) => {
  return json(await getLatestAiInsight(ctx));
}, { csrf: false, roles: ['admin', 'superadmin'] });
