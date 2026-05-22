import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { libraryLogSchema } from '@/server/http/schemas/library';
import { logViewService } from '@/server/services/library.service';
import { listAccessLogs } from '@/server/repositories/library.repository';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'library:*', 'write'))) {
    throw new ForbiddenError('library_write_denied');
  }
  const cursor = req.nextUrl.searchParams.get('cursor') ?? undefined;
  const logs = await listAccessLogs(ctx.prisma, params.id, cursor);
  
  // Mask IP addresses
  const maskedItems = logs.items.map(item => {
    let maskedIp = item.ipAddress;
    if (maskedIp) {
      const parts = maskedIp.split('.');
      if (parts.length === 4) {
        parts[3] = '*';
        maskedIp = parts.join('.');
      } else if (maskedIp.includes(':')) {
        // Simple IPv6 masking
        const v6parts = maskedIp.split(':');
        v6parts[v6parts.length - 1] = '*';
        maskedIp = v6parts.join(':');
      }
    }
    return { ...item, ipAddress: maskedIp };
  });

  return json({ ...logs, items: maskedItems });
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { actionType } = libraryLogSchema.parse(raw);
  await logViewService(ctx, claims.roles, params.id, actionType);
  return json({ ok: true });
});
