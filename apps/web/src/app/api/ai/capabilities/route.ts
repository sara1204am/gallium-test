import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getAICapabilities } from '@/server/ai/capabilities';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  const capabilities = await getAICapabilities(ctx);
  return json({ capabilities });
}, { csrf: false });
