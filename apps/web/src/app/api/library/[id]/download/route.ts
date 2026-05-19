import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getDownloadUrl } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const result = await getDownloadUrl(ctx, claims.roles, params.id);
  return json(result);
}, { csrf: false });
