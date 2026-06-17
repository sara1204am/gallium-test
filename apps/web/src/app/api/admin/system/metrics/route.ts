import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { infraMetricsService } from '@/server/services/infra-metrics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => json(await infraMetricsService(ctx)));
