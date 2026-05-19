// POST /api/library/upload/multipart/[id]/abort — abort a multipart upload.
// Calls S3 AbortMultipartUpload and marks the session aborted.
// ACL: library:write (service enforces session ownership).

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { abortMultipartUpload } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await abortMultipartUpload(ctx, claims.roles, params.id);
  return json({ ok: true });
});
