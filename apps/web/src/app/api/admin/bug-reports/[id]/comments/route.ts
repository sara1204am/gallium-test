import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import {
  addCommentService,
  listCommentsService,
} from '@/server/services/bug-report.service';
import { bugReportCommentSchema } from '@/server/http/schemas/bug-reports';

interface RouteParams {
  id: string;
}

export const GET = withAuth<RouteParams>(async ({ ctx, params }) => {
  const comments = await listCommentsService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    params.id,
  );
  return NextResponse.json(comments);
}, { csrf: false, roles: ['admin', 'superadmin'] });

export const POST = withAuth<RouteParams>(async ({ req, ctx, params }) => {
  const body = await req.json();
  const parsed = bugReportCommentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: parsed.error.issues } },
      { status: 422 },
    );
  }
  const comment = await addCommentService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    params.id,
    parsed.data.content,
  );
  return NextResponse.json(comment, { status: 201 });
}, { roles: ['admin', 'superadmin'] });
