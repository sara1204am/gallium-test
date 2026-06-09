import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { emailQueue } from '@/server/queues/email.queue';
import { renderPortalDeletionRequest } from '@/server/mailer/templates/portal-deletion-request';
import type { PortalLocale } from '@ga10/shared';
import { PORTAL_LOCALES } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GRACE_PERIOD_DAYS = 30;

function toLocale(value: string | null | undefined): PortalLocale {
  return (PORTAL_LOCALES as readonly string[]).includes(value ?? '')
    ? (value as PortalLocale)
    : 'en';
}

// POST /api/portal/account/delete-request — GDPR self-service deletion request.
// Sets deletionRequestedAt; the anonymizer job picks it up after 30 days.
// Sends a deletion-request confirmation email immediately.
export const POST = withPortalAuth(async ({ ctx, claims }) => {
  const now = new Date();
  const deletionDate = new Date(now.getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);

  const beneficiary = await ctx.prisma.beneficiary.update({
    where: { id: claims.beneficiaryId },
    data: { deletionRequestedAt: now },
    select: {
      email: true,
      firstName: true,
      preferredLanguage: true,
    },
  });

  if (beneficiary.email) {
    const mail = renderPortalDeletionRequest({
      firstName: beneficiary.firstName,
      deletionDate: deletionDate.toISOString().slice(0, 10),
      locale: toLocale(beneficiary.preferredLanguage),
    });
    try {
      await emailQueue.add('send', { to: beneficiary.email, ...mail });
    } catch (err) {
      ctx.logger.warn({ err, beneficiaryId: claims.beneficiaryId }, 'delete-request: email enqueue failed');
    }
  }

  return json({ ok: true });
});
