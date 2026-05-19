// POST /api/library/upload/multipart/[id]/complete — complete the multipart upload.
// Runs the confirm pipeline: HeadObject size check, magic-byte validation, scan enqueue.
// ACL: library:write (service enforces session ownership).

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { multipartCompleteSchema } from '@/server/http/schemas/library';
import { completeMultipartUpload } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = multipartCompleteSchema.parse(raw);
  const item = await completeMultipartUpload(ctx, claims.roles, params.id, input);
  return json(item);
});
