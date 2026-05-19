import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { summary } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  return json(await summary(ctx, claims.roles));
});
