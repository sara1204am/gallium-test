import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { libraryUploadInitSchema } from '@/server/http/schemas/library';
import { initFileUpload } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = libraryUploadInitSchema.parse(raw);
  const result = await initFileUpload(ctx, claims.roles, claims.sub, input);
  return json(result, 201);
});
