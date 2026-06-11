// Staff portal-account management for a single beneficiary.
// Uses staff JWT (withAuth) — NOT withPortalAuth.
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { staffCreatePortalAccountSchema } from '@ga10/shared';
import {
  getPortalAccountStatus,
  createPortalAccount,
  lockPortalAccount,
  unlockPortalAccount,
} from '@/server/services/portal-staff.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/admin/beneficiaries/[id]/portal-account */
export const GET = withAuth(
  async ({ ctx, params }) => {
    const { id } = params as { id: string };
    const status = await getPortalAccountStatus(ctx, id);
    return json(status);
  },
  { csrf: false, roles: ['admin', 'editor'] },
);

/** POST /api/admin/beneficiaries/[id]/portal-account — create portal account */
export const POST = withAuth(
  async ({ req, ctx, params }) => {
    const { id } = params as { id: string };
    const body = await req.json().catch(() => null);
    // The staffCreatePortalAccountSchema includes beneficiaryId but we take it
    // from the URL; strip it from the parsed input to avoid confusion.
    const parsed = staffCreatePortalAccountSchema.safeParse({
      ...body,
      beneficiaryId: id,
    });
    if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

    await createPortalAccount(ctx, id, {
      username: parsed.data.username,
      sendCredentialsTo: parsed.data.sendCredentialsTo,
    });
    return json({ ok: true }, 201);
  },
  { roles: ['admin', 'editor'] },
);

/** DELETE /api/admin/beneficiaries/[id]/portal-account — lock the account */
export const DELETE = withAuth(
  async ({ ctx, params }) => {
    const { id } = params as { id: string };
    await lockPortalAccount(ctx, id);
    return json({ ok: true });
  },
  { roles: ['admin', 'editor'] },
);

/** PATCH /api/admin/beneficiaries/[id]/portal-account — unlock the account */
export const PATCH = withAuth(
  async ({ ctx, params }) => {
    const { id } = params as { id: string };
    await unlockPortalAccount(ctx, id);
    return json({ ok: true });
  },
  { roles: ['admin', 'editor'] },
);
