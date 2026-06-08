import { ROLES } from '@ga10/shared';
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { adminCreatePortalAccountSchema } from '@/server/http/schemas/portal';
import { adminList, adminCreate } from '@/server/services/person-account.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LIMIT_MAX = 100;

export const GET = withAuth(async ({ req, ctx }) => {
  const url = new URL(req.url);
  const q = url.searchParams.get('q') ?? undefined;
  const statusRaw = url.searchParams.get('status');
  const status = statusRaw === 'active' || statusRaw === 'suspended' ? statusRaw : undefined;
  const limit = Math.min(Number(url.searchParams.get('limit') ?? '50'), LIMIT_MAX);
  const offset = Math.max(Number(url.searchParams.get('offset') ?? '0'), 0);
  const result = await adminList(ctx, { q, status, limit, offset });
  return json(result);
}, { csrf: false, roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] });

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = adminCreatePortalAccountSchema.parse(raw);
  const account = await adminCreate(ctx, input);
  return json({ account }, 201);
}, { roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] });
