import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { contactExportQuerySchema } from '@/server/http/schemas/address-book';
import { exportContactsService } from '@/server/services/address-book.service';
import { exportContacts } from '@/lib/contact-export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const sp = req.nextUrl.searchParams;
  const query = contactExportQuerySchema.parse({
    format: sp.get('format') ?? undefined,
    officeId: sp.get('officeId') ?? undefined,
    search: sp.get('search') ?? undefined,
    tags: sp.get('tags') ?? undefined,
    contactTypeCt: sp.get('contactTypeCt') ?? undefined,
    ids: sp.get('ids') ?? undefined,
  });

  const rows = await exportContactsService(ctx, claims.roles, query.format, {
    officeId: query.officeId,
    search: query.search,
    tags: query.tags,
    contactTypeCt: query.contactTypeCt,
  });

  const { content, mimeType, filename } = await exportContacts(rows, query.format);

  return new NextResponse(new Uint8Array(content), {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Total-Count': String(rows.length),
    },
  });
});
