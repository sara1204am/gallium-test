export interface PasswordResetEmailContext {
  userFirstName: string | null;
  resetUrl: string;
  expiresMinutes: number;
  requestIp: string;
}

export function renderPasswordReset(
  ctx: PasswordResetEmailContext,
): { subject: string; text: string; html: string } {
  const subject = 'Reset your Gallium password';
  const greeting = ctx.userFirstName ? `Hi ${ctx.userFirstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    `Someone (hopefully you) requested a password reset for your Gallium account. Open this link within ${ctx.expiresMinutes} minutes:`,
    '',
    ctx.resetUrl,
    '',
    `If you didn't request this, you can safely ignore the email — your password won't change until you open the link above. Request origin: ${ctx.requestIp}.`,
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>Someone (hopefully you) requested a password reset for your Gallium account. Open this link within <strong>${ctx.expiresMinutes} minutes</strong>:</p>
<p><a href="${ctx.resetUrl}">${ctx.resetUrl}</a></p>
<p style="color:#555;font-size:0.9em">If you didn't request this, you can safely ignore this email — your password won't change. Request origin: <code>${ctx.requestIp}</code>.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
