import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { hoursSummaryService } from '@/server/services/activity-event.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json(await hoursSummaryService(ctx, params.id)),
);
