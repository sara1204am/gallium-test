import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { listBatchesForUser, type HistoryFilters } from '@/server/services/data-import-history.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  entityType: z.string().max(50).optional(),
  status: z.string().max(20).optional(),
  level: z.enum(['SINGLE', 'MULTI']).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const GET = withAuth(async ({ req, ctx, claims }) => {
  if (!(await enforce(claims.roles, 'data_import:history', 'read'))) {
    throw new ForbiddenError('data_import_history_read_denied');
  }

  const input = listQuerySchema.parse({
    entityType: req.nextUrl.searchParams.get('entityType') ?? undefined,
    status: req.nextUrl.searchParams.get('status') ?? undefined,
    level: req.nextUrl.searchParams.get('level') ?? undefined,
    dateFrom: req.nextUrl.searchParams.get('dateFrom') ?? undefined,
    dateTo: req.nextUrl.searchParams.get('dateTo') ?? undefined,
    cursor: req.nextUrl.searchParams.get('cursor') ?? undefined,
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
  });

  const filters: HistoryFilters = {
    entityType: input.entityType,
    status: input.status,
    level: input.level,
    fromDate: input.dateFrom,
    toDate: input.dateTo,
    cursor: input.cursor,
    limit: input.limit,
  };

  const result = await listBatchesForUser(ctx, claims.sub, filters);
  return json({ batches: result.rows, nextCursor: result.nextCursor });
}, { csrf: false });
