import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { assignService } from '@/server/services/bug-report.service';
import { bugReportAssignSchema } from '@/server/http/schemas/bug-reports';

interface RouteParams {
  id: string;
}

export const POST = withAuth<RouteParams>(async ({ req, ctx, params }) => {
  const body = await req.json();
  const parsed = bugReportAssignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: parsed.error.issues } },
      { status: 422 },
    );
  }
  const assignment = await assignService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    params.id,
    parsed.data.assigneeEmail,
    parsed.data.assigneeName,
  );
  return NextResponse.json(assignment, { status: 200 });
}, { roles: ['admin', 'superadmin'] });
