import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { beneficiaryExportQuerySchema } from '@/server/http/schemas/beneficiary';
import { exportBeneficiariesService } from '@/server/services/beneficiary.service';
import { buildCsv, buildXlsx, exportContentType } from '@/server/services/_list/list-export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Full-dataset export (CSV/XLSX). Honors sort/search/filters/scope/column-ACL
// and only the requested (visible) columns. Streams the whole result set,
// capped server-side (the service flags when it trims).
export const GET = withAuth(
  async ({ req, ctx }) => {
    const raw = Object.fromEntries(req.nextUrl.searchParams);
    const query = beneficiaryExportQuerySchema.parse(raw);
    const { columns, rows, capped } = await exportBeneficiariesService(ctx, query);

    const filename = `beneficiaries.${query.format}`;
    const headers: Record<string, string> = {
      'content-type': exportContentType(query.format),
      'content-disposition': `attachment; filename="${filename}"`,
      ...(capped ? { 'x-export-capped': '1' } : {}),
    };

    if (query.format === 'xlsx') {
      const buf = await buildXlsx(columns, rows, 'Beneficiaries');
      return new NextResponse(new Blob([new Uint8Array(buf)]), { headers });
    }
    return new NextResponse(buildCsv(columns, rows), { headers });
  },
  { csrf: false },
);
