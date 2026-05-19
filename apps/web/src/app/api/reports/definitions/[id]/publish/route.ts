import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { publishDefinitionService } from '@/server/services/report-definition.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await publishDefinitionService(ctx, id));
});
