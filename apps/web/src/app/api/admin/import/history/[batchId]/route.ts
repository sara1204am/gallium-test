import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { getBatchDetail, getBatchRows } from '@/server/services/data-import-history.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const rowsQuerySchema = z.object({
  status: z.string().max(20).optional(),
  level: z.enum(['PARENT', 'CHILD']).optional(),
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = withAuth<{ batchId: string }>(async ({ req, ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'data_import:history', 'read'))) {
    throw new ForbiddenError('data_import_history_read_denied');
  }

  const includeRows = req.nextUrl.searchParams.get('include') === 'rows';
  const detail = await getBatchDetail(ctx, params.batchId, claims.sub);

  if (!includeRows) {
    return json({ batch: detail, rows: null, nextCursor: null });
  }

  const input = rowsQuerySchema.parse({
    status: req.nextUrl.searchParams.get('status') ?? undefined,
    level: req.nextUrl.searchParams.get('level') ?? undefined,
    cursor: req.nextUrl.searchParams.get('cursor') ?? undefined,
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
  });

  const page = await getBatchRows(ctx, params.batchId, input);
  return json({ batch: detail, rows: page.rows, total: page.total, nextCursor: page.nextCursor });
}, { csrf: false });
