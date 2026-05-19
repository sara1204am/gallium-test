// Magic-link email rendered for /api/auth/passkey/recovery/request-link.
// Plain-text body is the primary surface (i18n + accessibility); HTML is a
// light convenience wrapper. Tier 2+ will move to db-driven templates.

export interface RecoveryEmailContext {
  userFirstName: string | null;
  recoveryUrl: string;
  expiresMinutes: number;
  requestIp: string;
}

export function renderPasskeyRecovery(ctx: RecoveryEmailContext): { subject: string; text: string; html: string } {
  const subject = 'Recover your Gallium account';
  const greeting = ctx.userFirstName ? `Hi ${ctx.userFirstName},` : 'Hi,';
  const text = [
    greeting,
    '',
    `Someone (hopefully you) requested a passkey recovery link for your Gallium account. To continue, open this URL within ${ctx.expiresMinutes} minutes:`,
    '',
    ctx.recoveryUrl,
    '',
    `After clicking the link you'll need to enter your password. Once recovery completes, all of your existing passkeys will be revoked and you'll need to enroll new ones.`,
    '',
    `If you didn't request this, you can safely ignore the email — no changes happen until the link is opened and your password is entered. Request origin: ${ctx.requestIp}.`,
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>Someone (hopefully you) requested a passkey recovery link for your Gallium account. To continue, open this link within <strong>${ctx.expiresMinutes} minutes</strong>:</p>
<p><a href="${ctx.recoveryUrl}">${ctx.recoveryUrl}</a></p>
<p>After clicking the link you'll need to enter your password. Once recovery completes, <strong>all of your existing passkeys will be revoked</strong> and you'll need to enroll new ones.</p>
<p style="color:#555;font-size:0.9em">If you didn't request this, you can safely ignore the email — no changes happen until the link is opened and your password is entered. Request origin: <code>${ctx.requestIp}</code>.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
