interface DigestStats {
  weekLabel: string;
  totalOpened: number;
  totalResolved: number;
  currentlyOpen: number;
  bySeverity: Record<string, number>;
  byPriority: Record<string, number>;
  topRoutes: Array<{ path: string; count: number }>;
}

function barWidth(count: number, max: number): number {
  if (max === 0) return 0;
  return Math.max(2, Math.round((count / max) * 100));
}

function esc(val: string | number): string {
  return String(val).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildDigestEmailHtml(stats: DigestStats): string {
  const severityKeys = Object.keys(stats.bySeverity).sort();
  const severityMax = Math.max(1, ...Object.values(stats.bySeverity));
  const severityBars = severityKeys
    .map(
      (k) =>
        `<tr>
          <td style="padding:4px 8px;">${esc(k)}</td>
          <td style="padding:4px 8px;text-align:right;">${stats.bySeverity[k] ?? 0}</td>
          <td style="padding:4px 8px;">
            <div style="background:#e2e8f0;border-radius:4px;height:8px;width:100%;">
              <div style="background:#6366f1;border-radius:4px;height:8px;width:${barWidth(stats.bySeverity[k] ?? 0, severityMax)}%;"></div>
            </div>
          </td>
        </tr>`,
    )
    .join('');

  const priorityKeys = Object.keys(stats.byPriority).sort();
  const priorityMax = Math.max(1, ...Object.values(stats.byPriority));
  const priorityBars = priorityKeys
    .map(
      (k) =>
        `<tr>
          <td style="padding:4px 8px;">${esc(k)}</td>
          <td style="padding:4px 8px;text-align:right;">${stats.byPriority[k] ?? 0}</td>
          <td style="padding:4px 8px;">
            <div style="background:#e2e8f0;border-radius:4px;height:8px;width:100%;">
              <div style="background:#f59e0b;border-radius:4px;height:8px;width:${barWidth(stats.byPriority[k] ?? 0, priorityMax)}%;"></div>
            </div>
          </td>
        </tr>`,
    )
    .join('');

  const routeRows = stats.topRoutes
    .map(
      (r) =>
        `<tr>
          <td style="padding:4px 8px;font-family:monospace;font-size:12px;">${esc(r.path)}</td>
          <td style="padding:4px 8px;text-align:right;font-weight:600;">${r.count}</td>
        </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,0.06);overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background:#0f172a;padding:24px 32px;">
              <h1 style="margin:0;font-size:20px;color:#ffffff;">Gallium Bug Reporter</h1>
              <p style="margin:6px 0 0;font-size:13px;color:#94a3b8;">Resumen semanal de bugs &mdash; semana ${esc(stats.weekLabel)}</p>
            </td>
          </tr>
          <!-- KPI cards -->
          <tr>
            <td style="padding:24px 32px;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="33%" style="padding:0 8px 0 0;" valign="top">
                    <div style="background:#f8fafc;border-radius:8px;padding:16px;text-align:center;border:1px solid #e2e8f0;">
                      <div style="font-size:28px;font-weight:700;color:#0f172a;">${stats.totalOpened}</div>
                      <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;">Opened This Week</div>
                    </div>
                  </td>
                  <td width="33%" style="padding:0 4px;" valign="top">
                    <div style="background:#f0fdf4;border-radius:8px;padding:16px;text-align:center;border:1px solid #dcfce7;">
                      <div style="font-size:28px;font-weight:700;color:#16a34a;">${stats.totalResolved}</div>
                      <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;">Resolved This Week</div>
                    </div>
                  </td>
                  <td width="33%" style="padding:0 0 0 8px;" valign="top">
                    <div style="background:#dbeafe;border-radius:8px;padding:16px;text-align:center;border:1px solid #bfdbfe;">
                      <div style="font-size:28px;font-weight:700;color:#1e40af;">${stats.currentlyOpen}</div>
                      <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;">Currently Open</div>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Severity distribution -->
          <tr>
            <td style="padding:0 32px 24px;">
              <h2 style="font-size:15px;margin:0 0 8px;color:#0f172a;">Severity Distribution</h2>
              <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${severityBars || '<tr><td colspan="3" style="padding:8px;color:#94a3b8;">No data</td></tr>'}
              </table>
            </td>
          </tr>
          <!-- Priority distribution -->
          <tr>
            <td style="padding:0 32px 24px;">
              <h2 style="font-size:15px;margin:0 0 8px;color:#0f172a;">Priority Distribution</h2>
              <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${priorityBars || '<tr><td colspan="3" style="padding:8px;color:#94a3b8;">No data</td></tr>'}
              </table>
            </td>
          </tr>
          ${stats.topRoutes.length > 0 ? `
          <!-- Top routes -->
          <tr>
            <td style="padding:0 32px 24px;">
              <h2 style="font-size:15px;margin:0 0 8px;color:#0f172a;">Top Affected Routes</h2>
              <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${routeRows}
              </table>
            </td>
          </tr>
          ` : ''}
          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;padding:16px 32px;text-align:center;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                Este es un resumen autom&aacute;tico generado por Gallium &bull; ${new Date().toISOString().split('T')[0]}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
