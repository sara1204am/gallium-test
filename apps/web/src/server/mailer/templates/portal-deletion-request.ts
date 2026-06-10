// Portal v2 — deletion request confirmation email.
// Sent immediately after POST /api/portal/account/delete-request.
// Informs the beneficiary of the 30-day grace period.
import type { PortalLocale } from '@ga10/shared';

export interface PortalDeletionRequestContext {
  firstName: string | null;
  /** ISO-8601 date string of the scheduled deletion (requestedAt + 30 days). */
  deletionDate: string;
  locale: PortalLocale;
}

export function renderPortalDeletionRequest(
  ctx: PortalDeletionRequestContext,
): { subject: string; text: string; html: string } {
  const subject = 'Your account deletion request has been received';
  const greeting = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi,';

  const text = [
    greeting,
    '',
    'We have received your request to permanently delete your account.',
    '',
    `Your account and all associated personal data will be permanently deleted on ${ctx.deletionDate}.`,
    '',
    'If you change your mind before that date, please contact support.',
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>We have received your request to permanently delete your account.</p>
<p>Your account and all associated personal data will be permanently deleted on <strong>${ctx.deletionDate}</strong>.</p>
<p style="color:#555;font-size:0.9em">If you change your mind before that date, please contact support.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
