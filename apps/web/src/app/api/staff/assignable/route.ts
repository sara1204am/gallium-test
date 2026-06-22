import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { assignableWorkersQuerySchema } from '@/server/http/schemas/staff';
import { listAssignableWorkersService } from '@/server/services/assignable-workers.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const parsed = assignableWorkersQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) throw new ValidationError(parsed.error.message);
  const rows = await listAssignableWorkersService(ctx, parsed.data.officeId);
  return json(rows);
});
