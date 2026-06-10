// Portal v2 — account locked alert (5 failed logins in 15min → 30min lock).
import type { PortalLocale } from '@ga10/shared';

export interface PortalAccountLockedContext {
  firstName: string | null;
  lockMinutes: number;
  forgotPasswordUrl: string;
  locale: PortalLocale;
}

export function renderPortalAccountLocked(
  ctx: PortalAccountLockedContext,
): { subject: string; text: string; html: string } {
  const subject = 'Your account has been locked';
  const greeting = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    `We detected several failed sign-in attempts, so your account has been temporarily locked for ${ctx.lockMinutes} minutes for your security.`,
    '',
    "If this was you, just wait and try again later. If you've forgotten your password, you can reset it here:",
    '',
    ctx.forgotPasswordUrl,
    '',
    'If this was not you, please reset your password as a precaution.',
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>We detected several failed sign-in attempts, so your account has been temporarily locked for <strong>${ctx.lockMinutes} minutes</strong> for your security.</p>
<p>If you've forgotten your password, you can reset it here:</p>
<p><a href="${ctx.forgotPasswordUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Reset password</a></p>
<p style="color:#555;font-size:0.9em">If this was not you, please reset your password as a precaution.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
