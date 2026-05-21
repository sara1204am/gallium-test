import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { listFileVersions } from '@/server/repositories/library.repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const items = await listFileVersions(ctx.prisma, params.id);
  return json({ items });
}, { csrf: false });
