import { NextResponse } from 'next/server';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogExportSchema } from '@/server/http/schemas/catalog';
import { exportCatalogs } from '@/server/services/catalog-export.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogExportSchema.parse(body);
  const result = await exportCatalogs(ctx, input);

  const responseBody = result.data instanceof Buffer
    ? new Uint8Array(result.data)
    : result.data;
  return new NextResponse(responseBody, {
    headers: {
      'content-type': result.mimeType,
      'content-disposition': `attachment; filename="${result.fileName}"`,
    },
  });
});
