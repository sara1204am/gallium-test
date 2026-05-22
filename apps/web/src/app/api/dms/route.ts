import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { initUpload, list } from '@/server/services/dms.service';
import {
  fileMimeSchema,
  fileNameSchema,
  fileSizeSchema,
  dmsTagsSchema,
} from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

const ALLOWED_SORT_FIELDS = new Set(['name', 'categoryCt', 'fileSize', 'scanStatus', 'createdAt']);

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const search = req.nextUrl.searchParams;
  const categoryCt = search.get('category') ?? undefined;
  const model = search.get('model') ?? undefined;
  const modelId = search.get('modelId') ?? undefined;
  const q = search.get('search')?.trim() || undefined;
  const cursor = search.get('cursor') ?? undefined;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(search.get('limit') ?? DEFAULT_LIMIT)));
  const offset = Math.max(0, Number(search.get('offset') ?? 0));

  let sort: { field: 'name' | 'categoryCt' | 'fileSize' | 'scanStatus' | 'createdAt'; dir: 'asc' | 'desc' } | undefined;
  const sortParam = search.get('sort');
  if (sortParam) {
    const [field, dir] = sortParam.split(':');
    if (field && ALLOWED_SORT_FIELDS.has(field)) {
      sort = {
        field: field as 'name' | 'categoryCt' | 'fileSize' | 'scanStatus' | 'createdAt',
        dir: dir === 'asc' ? 'asc' : 'desc',
      };
    }
  }

  const result = await list(ctx, claims.roles, {
    categoryCt,
    model,
    modelId,
    search: q,
    cursor,
    sort,
    limit,
    offset: cursor ? undefined : offset,
  });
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
