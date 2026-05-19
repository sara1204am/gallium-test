import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { parse as csvParse } from 'csv-parse/sync';
import { discoverEntityFields, discoverImportableModelNames } from '@/server/services/data-import-autodiscovery.service';
import { aiMapColumns } from '@/server/services/data-import-mapper.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims }) => {
  if (!claims.roles.includes('super_admin') && !claims.roles.includes('admin')) throw new ForbiddenError();

  const batches = await prisma.data_import_batch.findMany({
    where: { userId: claims.sub },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return json({ batches });
}, { csrf: false });

export const POST = withAuth(async ({ req, claims }) => {
  if (!claims.roles.includes('super_admin') && !claims.roles.includes('admin')) throw new ForbiddenError();

  const formData = await req.formData().catch(() => { throw new ValidationError('invalid_form'); });
  const file = formData.get('file');
  if (!(file instanceof File)) throw new ValidationError('file_required');
  if (!file.name.endsWith('.csv')) throw new ValidationError('csv_only');
  if (file.size > 10 * 1024 * 1024) throw new ValidationError('file_too_large');

  const entityType = (formData.get('entityType') as string) || 'beneficiary';
  const officeId = formData.get('officeId') as string | null;

  const importableModels = discoverImportableModelNames();
  if (!importableModels.includes(entityType)) throw new ValidationError('unsupported_entity');

  const text = await file.text();
  const rows = csvParse(text, { columns: true, skip_empty_lines: true, bom: true }) as Array<Record<string, string>>;
  if (rows.length === 0) throw new ValidationError('empty_csv');

  const fields = discoverEntityFields(entityType);
  const columns = Object.keys(rows[0]!);
  const mapping = await aiMapColumns(columns, fields);

  const batch = await prisma.data_import_batch.create({
    data: {
      userId: claims.sub,
      officeId: officeId ?? null,
      entityType,
      fileName: file.name,
      status: 'MAPPING',
      mapping,
      totalRows: rows.length,
      updatedAt: Date.now(),
    },
  });

  await prisma.data_import_row.createMany({
    data: rows.map((row, i) => ({
      batchId: batch.id,
      rowIndex: i,
      rawData: row,
    })),
  });

  return json({
    batchId: batch.id,
    columns,
    mapping,
    totalRows: rows.length,
    previewRows: rows.slice(0, 5),
    entityType,
    entityFields: fields.map((f) => f.name),
  }, 201);
});
