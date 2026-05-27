export interface BugReportDigestContext {
  weekIso: string;
  openedThisWeek: number;
  resolvedThisWeek: number;
  currentlyOpen: number;
  topRoutes: Array<{ pageUrl: string; count: number }>;
  bySeverity: Array<{ key: string; count: number }>;
}

export function renderBugReportDigest(ctx: BugReportDigestContext): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `[Gallium] Resumen semanal de bugs — semana ${ctx.weekIso}`;
  const text = [
    `Resumen semanal de bugs — semana ${ctx.weekIso}`,
    '',
    `Abiertos esta semana: ${ctx.openedThisWeek}`,
    `Resueltos esta semana: ${ctx.resolvedThisWeek}`,
    `Abiertos actualmente: ${ctx.currentlyOpen}`,
    '',
    `Top rutas:`,
    ...ctx.topRoutes.map((r) => `  - ${r.pageUrl || '—'}: ${r.count}`),
    '',
    `Por severidad:`,
    ...ctx.bySeverity.map((s) => `  - ${s.key}: ${s.count}`),
  ].join('\n');

  const routesHtml = ctx.topRoutes
    .map((r) => `<tr><td>${escapeHtml(r.pageUrl || '—')}</td><td style="text-align:right">${r.count}</td></tr>`)
    .join('');
  const sevHtml = ctx.bySeverity
    .map((r) => `<tr><td>${escapeHtml(r.key)}</td><td style="text-align:right">${r.count}</td></tr>`)
    .join('');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;line-height:1.5">
<h1 style="font-size:20px">Resumen semanal de bugs — semana ${escapeHtml(ctx.weekIso)}</h1>
<table style="border-collapse:collapse;font-size:14px">
<tr><td style="padding:4px 12px 4px 0;color:#555">Abiertos esta semana</td><td>${ctx.openedThisWeek}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Resueltos esta semana</td><td>${ctx.resolvedThisWeek}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#555">Abiertos actualmente</td><td>${ctx.currentlyOpen}</td></tr>
</table>
<h2 style="font-size:16px">Top rutas</h2>
<table style="border-collapse:collapse;font-size:13px;width:100%">${routesHtml}</table>
<h2 style="font-size:16px">Por severidad</h2>
<table style="border-collapse:collapse;font-size:13px;width:100%">${sevHtml}</table>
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
