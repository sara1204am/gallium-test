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

  return new NextResponse(result.data instanceof Buffer ? result.data.buffer.slice(result.data.byteOffset, result.data.byteOffset + result.data.byteLength) as ArrayBuffer : result.data, {
    headers: {
      'content-type': result.mimeType,
      'content-disposition': `attachment; filename="${result.fileName}"`,
    },
  });
});
