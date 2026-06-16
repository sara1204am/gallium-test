import { type NextRequest, NextResponse } from 'next/server';
import { UnauthorizedError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import { getV1PreviewData } from '@/server/services/report-template.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractApiKey(req: NextRequest): string {
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization');
  if (!header) throw new UnauthorizedError('missing_api_key');
  return header.startsWith('Bearer ') ? header.slice(7) : header;
}

// Escape data values before interpolating into the preview HTML (finding C-10 /
// §22). The template name/slug and the caller-supplied param keys+values are
// DATA, not markup, so a strict HTML-entity escape (not DOMPurify, which would
// keep "safe" tags) is the correct tool and closes the reflected-XSS hole.
function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function GET(req: NextRequest, routeCtx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await routeCtx.params;
    const fullKey = extractApiKey(req);

    const rawParams: Record<string, unknown> = {};
    req.nextUrl.searchParams.forEach((val, key) => { rawParams[key] = val; });

    const preview = await getV1PreviewData(fullKey, slug, rawParams);

    // Build a minimal HTML preview using page titles and parameter summary
    const pageSummaries = preview.pages.map((p, i) => `<li>Page ${i + 1} — ${p.elementCount} element(s)</li>`);

    const paramRows = Object.entries(preview.params)
      .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`)
      .join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Preview — ${escapeHtml(preview.name)}</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 2rem; max-width: 800px; margin: 0 auto; }
    table { border-collapse: collapse; width: 100%; margin-bottom: 1rem; }
    td, th { border: 1px solid #ddd; padding: 0.5rem; text-align: left; }
    h1 { font-size: 1.5rem; }
    h2 { font-size: 1.1rem; margin-top: 1.5rem; }
  </style>
</head>
<body>
  <h1>${escapeHtml(preview.name)}</h1>
  <p>Slug: <code>${escapeHtml(preview.slug)}</code></p>
  <h2>Parameters</h2>
  <table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>${paramRows}</tbody></table>
  <h2>Pages</h2>
  <ul>${pageSummaries.join('')}</ul>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch (e) {
    if (e instanceof Error && 'status' in e) return fromHttpError(e as Parameters<typeof fromHttpError>[0]);
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
