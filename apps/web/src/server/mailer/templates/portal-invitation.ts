// Portal v2 — staff-sent invitation (one-time code, 7-day TTL). Links to
// /portal/signup?invitation=CODE where the beneficiary sets username+password.
import type { PortalLocale } from '@ga10/shared';

export interface PortalInvitationContext {
  firstName: string | null;
  signupUrl: string;
  expiresDays: number;
  locale: PortalLocale;
}

export function renderPortalInvitation(
  ctx: PortalInvitationContext,
): { subject: string; text: string; html: string } {
  const subject = "You've been invited to the beneficiary portal";
  const greeting = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    `You've been invited to set up your beneficiary portal account. Use the link below to choose your username and password. The link expires in ${ctx.expiresDays} days.`,
    '',
    ctx.signupUrl,
    '',
    'If you did not expect this invitation, you can safely ignore this email.',
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>You've been invited to set up your beneficiary portal account. Use the button below to choose your username and password. The link expires in <strong>${ctx.expiresDays} days</strong>.</p>
<p><a href="${ctx.signupUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Set up my account</a></p>
<p style="color:#555;font-size:0.9em">If you did not expect this invitation, you can safely ignore this email.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
