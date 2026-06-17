import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { withListHandler } from '@/server/http/list-handler';
import { initUpload, listDmsService } from '@/server/services/dms.service';
import { dmsListQuerySchema } from '@/server/http/schemas/dms';
import {
  fileMimeSchema,
  fileNameSchema,
  fileSizeSchema,
  dmsTagsSchema,
} from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// List: shared toolkit wrapper parses the query (cursor/limit/sort/search/filter
// + category/model/modelId); the service resolves office scope + translates the
// advanced filter groups server-side. Returns `{ rows, nextCursor, total }`.
export const GET = withListHandler(dmsListQuerySchema, listDmsService);

const uploadInitSchema = z
  .object({
    name: z.string().min(1).max(100),
    fileName: fileNameSchema,
    fileMime: fileMimeSchema,
    fileSize: z.coerce.number().pipe(fileSizeSchema),
    categoryCt: z.string().max(100).optional(),
    description: z.string().max(2000).optional(),
    tags: dmsTagsSchema.optional(),
    model: z.string().max(100).optional(),
    modelId: z.string().max(50).optional(),
  })
  .strict();

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = uploadInitSchema.parse(raw);

  const result = await initUpload(ctx, claims.roles, claims.sub, input);
  return json(result);
});
