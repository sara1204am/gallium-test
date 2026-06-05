// POST /api/upload/presign (UPL-005)
//
// Mints a presigned upload target for the Sync v2 upload queue. Files over the
// multipart threshold get an S3 `uploadId` + part-URL template + chunkSize;
// smaller files get a single presigned PUT URL. The entity row itself is created
// via the normal sync op (F6); this route only presigns the object storage key.
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { presignSchema } from '@/server/http/schemas/upload';
import { withAuth } from '@/server/http/with-auth';
import { presign } from '@/server/services/upload.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const parsed = presignSchema.safeParse(await req.json());
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());
  return json(await presign(ctx, claims, parsed.data));
});
