import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { batchUpdateStatusService } from '@/server/services/bug-report.service';
import { bugReportBatchSchema } from '@/server/http/schemas/bug-reports';
import type { BugReportStatus } from '@ga10/shared';

export const PATCH = withAuth(async ({ req, ctx }) => {
  const body = await req.json();
  const parsed = bugReportBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: parsed.error.issues } },
      { status: 422 },
    );
  }
  const result = await batchUpdateStatusService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    parsed.data.ids,
    parsed.data.status as BugReportStatus,
  );
  return NextResponse.json(result);
}, { roles: ['admin', 'superadmin'] });
