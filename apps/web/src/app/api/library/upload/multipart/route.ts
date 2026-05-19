// POST /api/library/upload/multipart — initiate a multipart upload session.
// ACL: library:write (requireAuth + service-layer enforce).
// Rate-limited: 30 inits/user/hour.

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkLibraryUploadRate } from '@/server/auth/rate-limit';
import { multipartInitSchema } from '@/server/http/schemas/library';
import { initMultipartUpload } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkLibraryUploadRate(claims.sub);
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = multipartInitSchema.parse(raw);
  const result = await initMultipartUpload(ctx, claims.roles, claims.sub, input);
  return json(result, 201);
});
