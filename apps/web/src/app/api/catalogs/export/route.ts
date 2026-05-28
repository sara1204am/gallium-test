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

  const blob = new Blob([result.data], { type: result.mimeType });
  return new NextResponse(blob, {
    headers: {
      'content-disposition': `attachment; filename="${result.fileName}"`,
    },
  });
});
