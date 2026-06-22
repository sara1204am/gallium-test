import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { caseloadSnapshot } from '@/server/services/analytics.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  const data = await caseloadSnapshot(ctx);
  return json({ rows: data });
}, { csrf: false });
