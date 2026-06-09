// Staff bulk portal-invitation for up to 100 beneficiaries.
// Uses staff JWT (withAuth) — NOT withPortalAuth.
// Resolves each beneficiary's stored email from the DB in one query,
// then dispatches invitations in batches of 5.
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { staffBulkInvitationSchema } from '@ga10/shared';
import type { RequestContext } from '@/server/http/context';
import { sendPortalInvitation } from '@/server/services/portal-staff.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/admin/beneficiaries/bulk/portal-invitation */
export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = await req.json().catch(() => null);
    const parsed = staffBulkInvitationSchema.safeParse(body);
    if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

    const result = await bulkSendInvitationsFromIds(ctx, parsed.data.beneficiaryIds);
    return json(result);
  },
  { roles: ['admin', 'editor'] },
);

// Fetches stored emails for all IDs in one query, then dispatches in batches.
async function bulkSendInvitationsFromIds(
  ctx: RequestContext,
  beneficiaryIds: string[],
): Promise<{ sent: number; failed: number; errors: Array<{ id: string; reason: string }> }> {
  const rows = await ctx.prisma.beneficiary.findMany({
    where: { id: { in: beneficiaryIds }, softDelete: false },
    select: { id: true, email: true },
  });

  const emailById = new Map(rows.map((r) => [r.id, r.email]));

  let sent = 0;
  let failed = 0;
  const errors: Array<{ id: string; reason: string }> = [];

  const BATCH_SIZE = 5;
  for (let i = 0; i < beneficiaryIds.length; i += BATCH_SIZE) {
    const batch = beneficiaryIds.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (id) => {
        const email = emailById.get(id);
        if (!email) {
          failed++;
          errors.push({ id, reason: 'no_email' });
          return;
        }
        try {
          await sendPortalInvitation(ctx, id, { email });
          sent++;
        } catch (e) {
          failed++;
          errors.push({
            id,
            reason: e instanceof Error ? e.message : 'unknown',
          });
        }
      }),
    );
  }

  return { sent, failed, errors };
}
