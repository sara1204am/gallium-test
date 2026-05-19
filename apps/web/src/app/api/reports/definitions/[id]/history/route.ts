import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getDefinitionHistoryService } from '@/server/services/report-definition.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await getDefinitionHistoryService(ctx, id));
}, { csrf: false });
