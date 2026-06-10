// Staff portal-invitation for a single beneficiary.
// Uses staff JWT (withAuth) — NOT withPortalAuth.
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { staffSendInvitationSchema } from '@ga10/shared';
import { sendPortalInvitation } from '@/server/services/portal-staff.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/beneficiaries/[id]/portal-invitation */
export const POST = withAuth(
  async ({ req, ctx, params }) => {
    const { id } = params as { id: string };
    const body = await req.json().catch(() => null);
    const parsed = staffSendInvitationSchema.safeParse({
      ...body,
      beneficiaryId: id,
    });
    if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

    await sendPortalInvitation(ctx, id, { email: parsed.data.email });
    return json({ ok: true }, 201);
  },
  { roles: ['admin', 'editor'] },
);
