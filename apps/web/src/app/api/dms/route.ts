import { ZodError, z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { initUpload, list } from '@/server/services/dms.service';
import { fileMimeSchema, fileNameSchema, fileSizeSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const search = req.nextUrl.searchParams;
  const categoryCt = search.get('category') ?? undefined;
  const model = search.get('model') ?? undefined;
  const modelId = search.get('modelId') ?? undefined;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(search.get('limit') ?? DEFAULT_LIMIT)));
  const offset = Math.max(0, Number(search.get('offset') ?? 0));

  const result = await list(ctx, claims.roles, { categoryCt, model, modelId, limit, offset });
  return json(result);
});

const uploadInitSchema = z
  .object({
    name: z.string().min(1).max(100),
    fileName: fileNameSchema,
    fileMime: fileMimeSchema,
    fileSize: z.coerce.number().pipe(fileSizeSchema),
    categoryCt: z.string().max(100).optional(),
    description: z.string().max(2000).optional(),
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
