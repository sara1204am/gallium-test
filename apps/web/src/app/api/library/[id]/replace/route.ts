// POST /api/library/[id]/replace — replace the file on an existing library item.
// Snapshots the current file into library_file_version, then starts a new
// upload (single-PUT for small files, multipart for large files).
// ACL: library:write.
// Rate-limited: 30 inits/user/hour (shared with multipart init).

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkLibraryUploadRate } from '@/server/auth/rate-limit';
import { libraryReplaceInitSchema } from '@/server/http/schemas/library';
import { replaceFileInit } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  await checkLibraryUploadRate(claims.sub);
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = libraryReplaceInitSchema.parse(raw);
  const result = await replaceFileInit(ctx, claims.roles, claims.sub, params.id, input);
  return json(result, 201);
});
