// GET /api/library/upload/multipart/[id] — resume state (list uploaded parts).
// ACL: library:write (service enforces ownership).

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getMultipartStatus } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const status = await getMultipartStatus(ctx, claims.roles, params.id);
  return json(status);
}, { csrf: false });
