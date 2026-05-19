// POST /api/library/upload/multipart/[id]/part — presign one UploadPart URL.
// ACL: library:write (service enforces session ownership).

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { multipartPartSchema } from '@/server/http/schemas/library';
import { presignPart } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = multipartPartSchema.parse(raw);
  const result = await presignPart(ctx, claims.roles, params.id, input);
  return json(result);
});
