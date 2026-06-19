import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listScalesService } from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  const result = await listScalesService(ctx);
  return json({ rows: result });
});
