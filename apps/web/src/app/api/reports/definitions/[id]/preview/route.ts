// /api/reports/definitions/[id]/preview
//
//   GET  — server-renders the `ReportCanvas` STORED in the `report_definition`
//          row and returns the HTML document (used to open a saved report's
//          preview standalone).
//   POST — server-renders the `ReportCanvas` supplied in the request BODY and
//          returns `{ html }`. The designer's live-preview pane previews the
//          in-editor canvas, including unsaved edits, so it posts the current
//          canvas rather than relying on the stored row.
//
// Both share `definition.renderer.ts` so preview and PDF never drift.
// Auth: withAuth. CSRF: not required for GET; required for POST.

import { NextResponse } from 'next/server';
import { reportCanvasSchema } from '@ga10/shared';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { getDefinition } from '@/server/services/report-runner.service';
import { renderCanvas } from '@/server/reports/definition.renderer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const row = await getDefinition(ctx, id);

  const paramsOverride: Record<string, string> = {};
  if (req) {
    for (const [key, value] of req.nextUrl.searchParams.entries()) {
      const match = key.match(/^params\[(.*)\]$/);
      if (match && match[1]) {
        paramsOverride[match[1]] = value;
      }
    }
  }

  const html = await renderCanvas(ctx.prisma, row.canvas, {
    standalone: true,
    params: paramsOverride,
  });

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      // Preview is embedded in an iframe in the designer — allow same-origin framing.
      'X-Frame-Options': 'SAMEORIGIN',
    },
  });
}, { csrf: false });

export const POST = withAuth<{ id: string }>(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  // The body canvas is the authoritative source — `[id]` is the report the
  // editor is on, but the live preview renders the in-editor canvas.
  const canvas = reportCanvasSchema.parse((raw as { canvas?: unknown })?.canvas);

  const html = await renderCanvas(ctx.prisma, canvas, { standalone: true });

  return json({ html });
});
