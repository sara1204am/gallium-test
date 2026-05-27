import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { getAnalyticsService } from '@/server/services/bug-report.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const url = new URL(req.url);
  const fromParam = url.searchParams.get('from');
  const toParam = url.searchParams.get('to');

  if (!fromParam || !toParam) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: ['from and to are required'] } },
      { status: 422 },
    );
  }

  const from = new Date(fromParam);
  const to = new Date(toParam);

  if (isNaN(from.getTime()) || isNaN(to.getTime())) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: ['invalid date format'] } },
      { status: 422 },
    );
  }

  const data = await getAnalyticsService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    from,
    to,
  );
  return NextResponse.json(data);
}, { csrf: false, roles: ['admin', 'superadmin'] });
