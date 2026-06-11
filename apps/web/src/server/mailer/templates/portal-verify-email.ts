// Portal v2 — email verification (public signup, 6-char token, 24h TTL).
// Copy is English placeholder; `locale` is the beneficiary's preferredLanguage
// (fallback 'en') so a future i18n pass can branch without changing callers.
import type { PortalLocale } from '@ga10/shared';

export interface PortalVerifyEmailContext {
  firstName: string | null;
  verifyUrl: string;
  code: string;
  expiresHours: number;
  locale: PortalLocale;
}

export function renderPortalVerifyEmail(
  ctx: PortalVerifyEmailContext,
): { subject: string; text: string; html: string } {
  const subject = 'Verify your email';
  const greeting = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    `Welcome! Please verify your email to activate your account. This link expires in ${ctx.expiresHours} hours.`,
    '',
    ctx.verifyUrl,
    '',
    `Your verification code: ${ctx.code}`,
    '',
    "If you didn't create this account, you can safely ignore this email.",
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>Welcome! Please verify your email to activate your account. This link expires in <strong>${ctx.expiresHours} hours</strong>.</p>
<p><a href="${ctx.verifyUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Verify email</a></p>
<p style="color:#555">Verification code: <strong style="font-family:monospace;font-size:1.1em">${ctx.code}</strong></p>
<p style="color:#555;font-size:0.9em">If you didn't create this account, you can safely ignore this email.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
