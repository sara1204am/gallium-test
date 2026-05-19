import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { list } from '@/server/services/form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  return json({ items: await list(ctx) });
});
