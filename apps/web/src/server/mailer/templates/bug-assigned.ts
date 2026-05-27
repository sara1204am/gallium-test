export interface BugAssignedEmailContext {
  title: string;
  description: string;
  steps?: string | null;
  severity: string;
  pageUrl: string | null;
  screenshotUrl?: string | null;
  deepLink: string;
  assignedByFirstName: string | null;
  assignedByLastName: string | null;
}

export function renderBugAssigned(
  ctx: BugAssignedEmailContext,
): { subject: string; text: string; html: string } {
  const subject = `[Gallium] Bug asignado: ${ctx.title}`;
  const assignedByName = [ctx.assignedByFirstName, ctx.assignedByLastName]
    .filter(Boolean)
    .join(' ')
    .trim() || 'un administrador';

  const textLines = [
    `Se te asignó un nuevo bug en Gallium.`,
    '',
    `Título: ${ctx.title}`,
    `Severidad: ${ctx.severity}`,
    `Descripción: ${ctx.description}`,
  ];
  if (ctx.steps) textLines.push(`Pasos:`, ctx.steps);
  if (ctx.pageUrl) textLines.push(`URL: ${ctx.pageUrl}`);
  if (ctx.screenshotUrl) textLines.push(`Captura: ${ctx.screenshotUrl}`);
  textLines.push('', `Ver en admin: ${ctx.deepLink}`);
  textLines.push('', `Asignado por ${assignedByName}.`);
  const text = textLines.join('\n');

  const stepsHtml = ctx.steps
    ? `<p><strong>Pasos:</strong></p><pre style="white-space:pre-wrap;background:#f4f4f5;padding:8px;border-radius:4px">${escapeHtml(ctx.steps)}</pre>`
    : '';
  const screenshotHtml = ctx.screenshotUrl
    ? `<p><a href="${ctx.screenshotUrl}">Ver captura de pantalla</a></p>`
    : '';

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>Se te asignó un nuevo bug en <strong>Gallium</strong>.</p>
<table style="border-collapse:collapse;font-size:14px">
<tr><td style="padding:4px 12px 4px 0;color:#555">Título</td><td><strong>${escapeHtml(ctx.title)}</strong></td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Severidad</td><td>${escapeHtml(ctx.severity)}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">URL</td><td>${ctx.pageUrl ? escapeHtml(ctx.pageUrl) : '—'}</td></tr>
</table>
<p><strong>Descripción:</strong></p>
<p style="white-space:pre-wrap">${escapeHtml(ctx.description)}</p>
${stepsHtml}
${screenshotHtml}
<p><a href="${ctx.deepLink}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Abrir en Gallium</a></p>
<p style="color:#555;font-size:0.9em">Asignado por ${escapeHtml(assignedByName)}.</p>
</body></html>`;

  return { subject, text, html };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
