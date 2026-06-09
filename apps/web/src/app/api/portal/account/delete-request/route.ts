import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/portal/account/delete-request — GDPR self-service deletion request.
// Sets deletionRequestedAt; the anonymizer job (Phase 7/8) picks it up after
// 30 days and permanently removes beneficiary PII.
export const POST = withPortalAuth(async ({ ctx, claims }) => {
  await ctx.prisma.beneficiary.update({
    where: { id: claims.beneficiaryId },
    data: { deletionRequestedAt: new Date() },
  });
  return json({ ok: true });
});
