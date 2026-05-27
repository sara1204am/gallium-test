import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { checkRecentService } from '@/server/services/bug-report.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const url = new URL(req.url);
  const pageUrl = url.searchParams.get('pageUrl');
  const hours = parseInt(url.searchParams.get('hours') ?? '24', 10);
  if (!pageUrl) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: ['pageUrl is required'] } },
      { status: 422 },
    );
  }
  const result = await checkRecentService(
    { prisma: ctx.prisma, userId: ctx.user!.id },
    pageUrl,
    hours,
  );
  return NextResponse.json(result);
});
