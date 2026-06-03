import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { statsService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  return json(await statsService(ctx));
});
