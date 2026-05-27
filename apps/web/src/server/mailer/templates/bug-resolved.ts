export interface BugResolvedEmailContext {
  firstName: string | null;
  title: string;
  description: string;
  reportedAt: string;
  adminNote?: string;
}

export function renderBugResolved(
  ctx: BugResolvedEmailContext,
): { subject: string; text: string; html: string } {
  const subject = `[Gallium] Bug resuelto: ${ctx.title}`;
  const greeting = ctx.firstName ? `Hola ${ctx.firstName},` : 'Hola,';
  const text = [
    greeting,
    '',
    `El reporte que enviaste "${ctx.title}" ha sido marcado como resuelto.`,
    '',
    `Resumen:`,
    `- Título: ${ctx.title}`,
    `- Descripción: ${ctx.description}`,
    `- Fecha de reporte: ${ctx.reportedAt}`,
    ...(ctx.adminNote ? ['', `Nota del equipo: ${ctx.adminNote}`] : []),
    '',
    'Gracias por ayudarnos a mejorar Gallium.',
    '',
    '— Gallium',
  ].join('\n');

  const noteHtml = ctx.adminNote
    ? `<p><strong>Nota del equipo:</strong> ${escapeHtml(ctx.adminNote)}</p>`
    : '';

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${escapeHtml(greeting)}</p>
<p>El reporte que enviaste "<strong>${escapeHtml(ctx.title)}</strong>" ha sido marcado como <strong>resuelto</strong>.</p>
<table style="border-collapse:collapse;font-size:14px">
<tr><td style="padding:4px 12px 4px 0;color:#555">Título</td><td>${escapeHtml(ctx.title)}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Descripción</td><td>${escapeHtml(ctx.description)}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Fecha</td><td>${escapeHtml(ctx.reportedAt)}</td></tr>
</table>
${noteHtml}
<p>Gracias por ayudarnos a mejorar Gallium.</p>
<p>— Gallium</p>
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
