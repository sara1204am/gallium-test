/**
 * GET /api/translations/export?status=draft|published&format=single|zip&lang=…
 *
 * Streams either a single `<lang>.json` or a ZIP of all locales. The Buffer
 * payload comes straight from `ExportService.buildExport` so the same
 * serialization path that the worker uses to write `messages/*.json` is
 * exercised here too.
 */
import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { error } from '@/server/http/response';
import { ExportService } from '@/server/services/translations/export.service';
import { ExportQuery } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ req, ctx }) => {
    const parsed = ExportQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return error(400, 'invalid_query', parsed.error.flatten());
    const out = await new ExportService(ctx).buildExport(parsed.data);
    // Cast Buffer → BodyInit (Buffer is a Uint8Array at runtime but the
    // strict DOM lib that ships with Next typecheck doesn't model that).
    return new NextResponse(out.data as unknown as BodyInit, {
      status: 200,
      headers: {
        'content-type': out.contentType,
        'content-disposition': `attachment; filename="${out.filename}"`,
      },
    });
  },
  { roles: ['admin', 'developer'], csrf: false },
);
