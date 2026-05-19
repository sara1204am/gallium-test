import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { exportTemplate } from '@/lib/contact-export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req }) => {
  const fmt = req.nextUrl.searchParams.get('format');
  const format = fmt === 'xlsx' ? 'xlsx' : 'csv';
  const { content, mimeType, filename } = await exportTemplate(format);

  return new NextResponse(new Uint8Array(content), {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'public, max-age=86400',
    },
  });
});
