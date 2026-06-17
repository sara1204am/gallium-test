import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { aiUsageTotalsService } from '@/server/services/ai-usage.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => json(await aiUsageTotalsService(ctx)));
