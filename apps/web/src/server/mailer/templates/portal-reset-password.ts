// Portal v2 — password reset (forgot-password, 32+ char token, 1h TTL).
import type { PortalLocale } from '@ga10/shared';

export interface PortalResetPasswordContext {
  firstName: string | null;
  resetUrl: string;
  expiresMinutes: number;
  requestIp: string;
  locale: PortalLocale;
}

export function renderPortalResetPassword(
  ctx: PortalResetPasswordContext,
): { subject: string; text: string; html: string } {
  const subject = 'Reset your password';
  const greeting = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    `Someone (hopefully you) requested a password reset. Open this link within ${ctx.expiresMinutes} minutes:`,
    '',
    ctx.resetUrl,
    '',
    `If you didn't request this, you can safely ignore this email — your password won't change. Request origin: ${ctx.requestIp}.`,
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>Someone (hopefully you) requested a password reset. Open this link within <strong>${ctx.expiresMinutes} minutes</strong>:</p>
<p><a href="${ctx.resetUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Reset password</a></p>
<p style="color:#555;font-size:0.9em">If you didn't request this, you can safely ignore this email — your password won't change. Request origin: <code>${ctx.requestIp}</code>.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
