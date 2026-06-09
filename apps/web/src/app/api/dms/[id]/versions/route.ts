import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { initVersionUpload, listVersions } from '@/server/services/dms.service';
import { fileMimeSchema, fileNameSchema, fileSizeSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await listVersions(ctx, claims.roles, id);
  return json({ items: result });
});

const versionInitSchema = z
  .object({
    fileName: fileNameSchema,
    fileMime: fileMimeSchema,
    fileSize: z.coerce.number().pipe(fileSizeSchema),
  })
  .strict();

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = versionInitSchema.parse(raw);
  const result = await initVersionUpload(ctx, claims.roles, claims.sub, id, input);
  return json(result);
});
