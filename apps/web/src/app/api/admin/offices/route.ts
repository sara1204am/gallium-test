import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { officeCreateSchema, officeListQuerySchema } from '@/server/http/schemas/office';
import {
  createOfficeService,
  listOfficeTreeService,
  listOfficesFlatService,
} from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const raw = Object.fromEntries(req.nextUrl.searchParams);
  const query = officeListQuerySchema.parse(raw);

  if (query.tree) {
    const tree = await listOfficeTreeService(ctx);
    return json(tree);
  }

  const result = await listOfficesFlatService(ctx, { cursor: query.cursor, limit: query.limit, search: query.search });
  return json(result);
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = officeCreateSchema.parse(raw);
  const row = await createOfficeService(ctx, input);
  return json(row, 201);
});
