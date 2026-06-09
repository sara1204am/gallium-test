// Portal v2 — staff-created account credentials (emailVerified=true, password
// auto-generated). Sent when staff creates a portal account directly.
import type { PortalLocale } from '@ga10/shared';

export interface PortalCredentialsContext {
  firstName: string | null;
  username: string;
  temporaryPassword: string;
  loginUrl: string;
  locale: PortalLocale;
}

export function renderPortalCredentials(
  ctx: PortalCredentialsContext,
): { subject: string; text: string; html: string } {
  const subject = 'Your beneficiary portal account is ready';
  const greeting = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    'A portal account has been created for you. Sign in with the credentials below and change your password right away.',
    '',
    `Username: ${ctx.username}`,
    `Temporary password: ${ctx.temporaryPassword}`,
    '',
    ctx.loginUrl,
    '',
    'For your security, please change this password after your first sign-in.',
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>A portal account has been created for you. Sign in with the credentials below and change your password right away.</p>
<p style="background:#f3f4f6;padding:12px 16px;border-radius:6px">
  Username: <strong>${ctx.username}</strong><br/>
  Temporary password: <strong style="font-family:monospace">${ctx.temporaryPassword}</strong>
</p>
<p><a href="${ctx.loginUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Sign in</a></p>
<p style="color:#555;font-size:0.9em">For your security, please change this password after your first sign-in.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
