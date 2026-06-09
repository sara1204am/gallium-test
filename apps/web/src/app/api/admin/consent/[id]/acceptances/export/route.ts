import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { error } from '@/server/http/response';
import { acceptanceListQuerySchema } from '@/server/http/schemas/consent';
import { exportAcceptancesService } from '@/server/services/consent.service';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const { searchParams } = new URL(req.url);
  const query = acceptanceListQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  const { versionId, csv } = await exportAcceptancesService(ctx, id, {
    subjectType: query.data.subjectType,
    dateFrom: query.data.dateFrom,
    dateTo: query.data.dateTo,
    search: query.data.search,
  });
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${versionId}-acceptances.csv"`,
    },
  });
});
