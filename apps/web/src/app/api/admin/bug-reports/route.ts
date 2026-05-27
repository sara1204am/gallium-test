import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportQuerySchema } from '@/server/http/schemas/bug-reports';
import { listBugReportsService } from '@/server/services/bug-report.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const raw: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    raw[key] = value;
  });

  const parsed = bugReportQuerySchema.safeParse(raw);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  return json(
    await listBugReportsService(
      { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
      parsed.data,
    ),
  );
}, { csrf: false, roles: ['admin', 'superadmin'] });
