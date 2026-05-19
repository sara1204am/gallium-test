import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogImportSchema } from '@/server/http/schemas/catalog';
import { importCatalogItems, parseCatalogCSV, generateImportTemplate, autoDetectColumnMapping } from '@/server/services/catalog-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogImportSchema.parse(body);

  // Parse CSV content if provided
  if (body.csvContent) {
    const parsed = await parseCatalogCSV(ctx, body.csvContent, input.catalogId, input.columnMapping);
    if (parsed.errors.length > 0 && !input.dryRun) {
      return json({ errors: parsed.errors, detectedColumns: parsed.detectedColumns }, 400);
    }
    const result = await importCatalogItems(ctx, input.catalogId, parsed.rows, {
      updateExisting: input.updateExisting,
      aiTranslate: input.aiTranslate,
      sourceLang: input.sourceLang,
      dryRun: input.dryRun,
    });
    return json({ ...result, detectedColumns: parsed.detectedColumns });
  }

  const inputRows = input.rows ?? [];
  const result = await importCatalogItems(ctx, input.catalogId, inputRows.map((r) => ({
    code: String((r as Record<string, unknown>).code ?? ''),
    labelTranslations: (r as Record<string, unknown>).labelTranslations as Record<string, string> ?? {},
    sortOrder: Number((r as Record<string, unknown>).sortOrder ?? 0),
    active: (r as Record<string, unknown>).active !== false,
    parentCode: (r as Record<string, unknown>).parentCode as string | undefined,
  })), {
    updateExisting: input.updateExisting,
    aiTranslate: input.aiTranslate,
    sourceLang: input.sourceLang,
    dryRun: input.dryRun,
  });
  return json(result);
});

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = req.nextUrl;
  const action = searchParams.get('action');

  if (action === 'template') {
    const csv = generateImportTemplate();
    return new NextResponse(csv, {
      headers: {
        'content-type': 'text/csv',
        'content-disposition': 'attachment; filename="catalog-import-template.csv"',
      },
    });
  }

  if (action === 'detect') {
    const csvContent = searchParams.get('csv');
    if (!csvContent) throw new ValidationError('missing_csv');
    const { parse } = await import('csv-parse/sync');
    const records: Record<string, string>[] = parse(csvContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
    const firstRecord = records[0];
    const csvColumns = firstRecord ? Object.keys(firstRecord) : [];
    const mapping = autoDetectColumnMapping(csvColumns ?? []);
    return json({ detectedColumns: csvColumns, suggestedMapping: mapping });
  }

  return json({ message: 'Use POST to import or ?action=template to download template' });
}, { csrf: false });
