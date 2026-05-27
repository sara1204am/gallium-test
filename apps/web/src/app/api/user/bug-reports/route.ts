import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { getUserReportsService } from '@/server/services/bug-report.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const url = new URL(req.url);
  const limit = parseInt(url.searchParams.get('limit') ?? '50', 10);
  const reports = await getUserReportsService(
    { prisma: ctx.prisma, userId: ctx.user!.id },
    limit,
  );
  return NextResponse.json(reports);
}, { csrf: false });
