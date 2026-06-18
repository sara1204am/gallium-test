import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { listAssignableWorkersService } from '@/server/services/assignable-workers.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const officeId = req.nextUrl.searchParams.get('officeId');
  if (!officeId) throw new ValidationError('officeId_required');
  const rows = await listAssignableWorkersService(ctx, officeId);
  return json(rows);
});
