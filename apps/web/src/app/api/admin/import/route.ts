import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { storage } from '@/server/storage';
import { parseCsvFile, parseXlsxFile, detectFileFormat } from '@/server/services/data-import-parser.service';
import { aiMapColumns } from '@/server/services/data-import-mapper.service';
import { discoverEntityFields, discoverImportableModelNames } from '@/server/services/data-import-autodiscovery.service';
import { listBatchesForUser } from '@/server/services/data-import-history.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const uploadMetaSchema = z.object({
  entityType: z.string().min(1).max(50).optional(),
  officeId: z.string().max(50).optional(),
  level: z.enum(['SINGLE', 'MULTI']).default('SINGLE'),
  parentEntityType: z.string().max(50).optional(),
  childEntityType: z.string().max(50).optional(),
  fileKeyParent: z.string().max(500).optional(),
  fileKeyChild: z.string().max(500).optional(),
});

const historyQuerySchema = z.object({
  entityType: z.string().max(50).optional(),
  status: z.string().max(20).optional(),
  level: z.enum(['SINGLE', 'MULTI']).optional(),
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const input = historyQuerySchema.parse({
    entityType: req.nextUrl.searchParams.get('entityType') ?? undefined,
    status: req.nextUrl.searchParams.get('status') ?? undefined,
    level: req.nextUrl.searchParams.get('level') ?? undefined,
    cursor: req.nextUrl.searchParams.get('cursor') ?? undefined,
    limit: req.nextUrl.searchParams.get('limit') ?? undefined,
  });

  const entityType = input.entityType ?? 'beneficiary';
  if (!(await enforce(claims.roles, `data_import:${entityType}`, 'read'))) {
    throw new ForbiddenError('data_import_read_denied');
  }

  const result = await listBatchesForUser(ctx, claims.sub, {
    entityType: input.entityType,
    status: input.status,
    level: input.level,
    cursor: input.cursor,
    limit: input.limit,
  });
  return json({ batches: result.rows, nextCursor: result.nextCursor });
}, { csrf: false });

const PREVIEW_ROW_COUNT = 5;
const MAX_INLINE_BYTES = 10 * 1024 * 1024;

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const formData = await req.formData().catch(() => { throw new ValidationError('invalid_form'); });

  const entityType = (formData.get('entityType') as string) || 'beneficiary';
  if (!(await enforce(claims.roles, `data_import:${entityType}`, 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  const importableModels = discoverImportableModelNames();
  if (!importableModels.includes(entityType)) throw new ValidationError('unsupported_entity');

  const rawMeta = {
    entityType: (formData.get('entityType') as string) || undefined,
    officeId: (formData.get('officeId') as string) || undefined,
    level: ((formData.get('level') as string) || 'SINGLE') as 'SINGLE' | 'MULTI',
    parentEntityType: (formData.get('parentEntityType') as string) || undefined,
    childEntityType: (formData.get('childEntityType') as string) || undefined,
    fileKeyParent: (formData.get('fileKeyParent') as string) || undefined,
    fileKeyChild: (formData.get('fileKeyChild') as string) || undefined,
  };
  const meta = uploadMetaSchema.parse(rawMeta);

  const file = formData.get('file');
  let textRows: Array<Record<string, string>> = [];
  let columns: string[] = [];
  let fileName = (formData.get('fileName') as string) || 'upload.csv';
  let fileKeyParent = meta.fileKeyParent ?? null;
  const fileKeyChild = meta.fileKeyChild ?? null;
  let totalRows = 0;

  if (file instanceof File) {
    if (file.size > MAX_INLINE_BYTES) throw new ValidationError('file_too_large');
    const fmt = detectFileFormat(file.name, file.type);
    fileName = file.name;
    const buf = Buffer.from(await file.arrayBuffer());
    const parsed = await (fmt === 'xlsx' ? parseXlsxFile(buf) : parseCsvFile(buf));
    textRows = parsed.rows;
    columns = parsed.columns;
    totalRows = parsed.total;

    if (!fileKeyParent) {
      fileKeyParent = `data-import/${claims.sub}/${randomUUID()}/${fileName}`;
      await storage.put(fileKeyParent, buf, file.type || 'text/csv');
    }
  } else if (fileKeyParent) {
    const stream = await storage.get(fileKeyParent);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const buf = Buffer.concat(chunks);
    const fmt = detectFileFormat(fileName);
    const parsed = await (fmt === 'xlsx' ? parseXlsxFile(buf) : parseCsvFile(buf));
    textRows = parsed.rows;
    columns = parsed.columns;
    totalRows = parsed.total;
  } else {
    throw new ValidationError('file_or_key_required');
  }

  if (textRows.length === 0) throw new ValidationError('empty_csv');

  const fields = discoverEntityFields(entityType);
  const mapping = await aiMapColumns(columns, fields);

  const batch = await ctx.prisma.data_import_batch.create({
    data: {
      userId: claims.sub,
      officeId: meta.officeId ?? null,
      entityType,
      fileName,
      fileKeyParent,
      fileKeyChild,
      level: meta.level,
      parentEntityType: meta.parentEntityType ?? null,
      childEntityType: meta.childEntityType ?? null,
      status: 'MAPPING',
      mapping,
      totalRows,
      validationStatus: 'PENDING',
      duplicateStrategy: 'skip',
      updatedAt: Date.now(),
    },
  });

  await ctx.prisma.data_import_row.createMany({
    data: textRows.map((row, i) => ({
      batchId: batch.id,
      rowIndex: i,
      rawData: row as Prisma.InputJsonValue,
      level: 'PARENT',
    })),
  });

  return json({
    batchId: batch.id,
    level: batch.level,
    parentEntityType: batch.parentEntityType,
    childEntityType: batch.childEntityType,
    columns,
    mapping,
    totalRows,
    previewRows: textRows.slice(0, PREVIEW_ROW_COUNT),
    entityType,
    entityFields: fields.map((f) => f.name),
  }, 201);
});
