import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getOfficeStatsService } from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json(await getOfficeStatsService(ctx, params.id)),
);
