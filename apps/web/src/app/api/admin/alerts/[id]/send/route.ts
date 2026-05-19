import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { sendAlertService } from '@/server/services/alert.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  const alert = await sendAlertService(ctx, id);
  return json(alert);
});
