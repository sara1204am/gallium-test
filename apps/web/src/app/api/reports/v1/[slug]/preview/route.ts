import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/server/prisma';
import { verifyApiKey } from '@/server/services/report-api-key.service';
import { buildParamsValidator } from '@/server/reports/params-validator';
import { NotFoundError, UnauthorizedError, ValidationError } from '@/server/http/errors';
import { fromHttpError } from '@/server/http/response';
import type { CanvasState, ParameterDef } from '@ga10/shared';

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
    await verifyApiKey(fullKey, slug);

    const template = await prisma.reportTemplate.findFirst({
      where: { slug, isPublished: true },
      include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!template) throw new NotFoundError(`Template slug:${slug}`);

    const version = template.versions[0];
    if (!version) throw new NotFoundError('no_template_version');

    const rawParams: Record<string, unknown> = {};
    req.nextUrl.searchParams.forEach((val, key) => { rawParams[key] = val; });

    const paramDefs = (template.parameters as unknown as ParameterDef[]) ?? [];
    let parsedParams: Record<string, unknown>;
    try {
      parsedParams = buildParamsValidator(paramDefs).parse(rawParams) as Record<string, unknown>;
    } catch (e) {
      if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
      throw e;
    }

    const canvas = version.canvasJson as unknown as CanvasState;

    // Build a minimal HTML preview using page titles and parameter summary
    const pageSummaries = canvas.pages.map((p, i) => {
      const elementCount = p.elements.length;
      return `<li>Page ${i + 1} — ${elementCount} element(s)</li>`;
    });

    const paramRows = Object.entries(parsedParams)
      .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`)
      .join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Preview — ${escapeHtml(template.name)}</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 2rem; max-width: 800px; margin: 0 auto; }
    table { border-collapse: collapse; width: 100%; margin-bottom: 1rem; }
    td, th { border: 1px solid #ddd; padding: 0.5rem; text-align: left; }
    h1 { font-size: 1.5rem; }
    h2 { font-size: 1.1rem; margin-top: 1.5rem; }
  </style>
</head>
<body>
  <h1>${escapeHtml(template.name)}</h1>
  <p>Slug: <code>${escapeHtml(template.slug)}</code></p>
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
