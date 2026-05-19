export interface InvitationEmailContext {
  inviterName: string | null;
  inviteUrl: string;
  expiresHours: number;
}

export function renderInvitation(
  ctx: InvitationEmailContext,
): { subject: string; text: string; html: string } {
  const subject = 'You have been invited to Gallium';
  const sentBy = ctx.inviterName ? `by ${ctx.inviterName}` : 'by a Gallium administrator';
  const text = [
    `Hi,`,
    '',
    `You have been invited ${sentBy} to join Gallium. Click the link below to set up your account. The link expires in ${ctx.expiresHours} hours.`,
    '',
    ctx.inviteUrl,
    '',
    'If you did not expect this invitation, you can safely ignore this email.',
    '',
    '— Gallium',
  ].join('\n');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Hi,</p>
<p>You have been invited ${sentBy} to join <strong>Gallium</strong>. Click the link below to set up your account. The link expires in <strong>${ctx.expiresHours} hours</strong>.</p>
<p><a href="${ctx.inviteUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Accept invitation</a></p>
<p style="color:#555;font-size:0.9em">If you did not expect this invitation, you can safely ignore this email.</p>
<p>— Gallium</p>
</body></html>`;

  return { subject, text, html };
}
