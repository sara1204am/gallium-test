import { headers } from 'next/headers';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Stamp the per-request CSP nonce (set by middleware on `x-nonce`) on every
// <script>. Under the prod CSP (`script-src 'self' 'nonce-...' 'strict-dynamic'`)
// non-nonced scripts are blocked; with 'strict-dynamic' the nonced CDN <script src>
// is trusted and may load Swagger UI's further scripts. In dev the middleware may
// not have run, so the nonce can be absent — fall back to omitting the attribute.
function buildHtml(nonce: string | null): string {
  const nonceAttr = nonce ? ` nonce="${nonce}"` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GA10 API Docs</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    body { margin: 0; }
    .swagger-ui .topbar { background: #1e293b; }
    .swagger-ui .topbar .download-url-wrapper { display: none; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script${nonceAttr} src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script${nonceAttr}>
    SwaggerUIBundle({
      url: '/openapi.json',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
      layout: 'BaseLayout',
      requestInterceptor: (req) => {
        const match = document.cookie.match(new RegExp('(^| )ga10_csrf=([^;]+)'));
        const token = match ? decodeURIComponent(match[2]) : null;
        if (token) {
          req.headers['X-CSRF-Token'] = token;
        }
        return req;
      },
    });
  </script>
</body>
</html>`;
}

export async function GET() {
  const nonce = (await headers()).get('x-nonce');
  return new NextResponse(buildHtml(nonce), {
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}
