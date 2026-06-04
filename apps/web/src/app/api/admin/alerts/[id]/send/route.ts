import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { sendAlertService } from '@/server/services/alert.service';
import { requireAlertPermission } from '../../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const POST = withAuth<Params>(async ({ ctx, claims, params }) => {
  await requireAlertPermission(claims.roles, 'write');
  return json(await sendAlertService(ctx, params.id));
});
