import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { dataImportExecuteQueue } from '@/server/queues/data-import-execute.queue';
import { discoverEntityFields } from '@/server/services/data-import-autodiscovery.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const rowSchema = z.object({
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  email: z.string().email().max(100).optional().or(z.literal('')).transform((v) => v || undefined),
  phone: z.string().max(50).optional(),
  organization: z.string().max(150).optional(),
  address: z.string().max(500).optional(),
  contactTypeCt: z.string().max(50).optional(),
  officeId: z.string().max(50).optional(),
  notes: z.string().max(2000).optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  languagePref: z.string().max(50).optional(),
});

const confirmSchema = z.object({
  rows: z.array(rowSchema).max(5000),
  strategy: z.enum(['skip', 'overwrite', 'merge']).default('skip'),
  officeId: z.string().max(50).optional(),
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await enforce(claims.roles, 'data_import:address_book', 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = confirmSchema.parse(raw);

  const fields = discoverEntityFields('address_book');
  const mapping: Record<string, string> = {};
  for (const f of fields) mapping[f.name] = f.name;

  const batch = await ctx.prisma.data_import_batch.create({
    data: {
      id: randomUUID(),
      userId: claims.sub,
      officeId: input.officeId ?? null,
      entityType: 'address_book',
      fileName: `inline-${Date.now()}.json`,
      status: 'QUEUED',
      mapping,
      totalRows: input.rows.length,
      level: 'SINGLE',
      validationStatus: 'PENDING',
      duplicateStrategy: input.strategy === 'merge' ? 'merge' : input.strategy === 'overwrite' ? 'overwrite' : 'skip',
      updatedAt: Date.now(),
    },
  });

  await ctx.prisma.data_import_row.createMany({
    data: input.rows.map((row, i) => ({
      batchId: batch.id,
      rowIndex: i,
      rawData: row as Prisma.InputJsonValue,
      level: 'PARENT',
    })),
  });

  const job = await dataImportExecuteQueue.add('execute', {
    batchId: batch.id,
    userId: claims.sub,
  });

  await ctx.prisma.data_import_batch.update({
    where: { id: batch.id },
    data: { jobId: job.id, updatedAt: Date.now() },
  });

  return json({ batchId: batch.id, jobId: job.id, status: 'QUEUED', totalRows: input.rows.length }, 202);
});
