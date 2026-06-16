import { Worker } from 'bullmq';
import { createRequire } from 'node:module';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';

const require = createRequire(import.meta.url);

export interface FormEngineExportJobData {
  jobId: string;
  formDefinitionId: string;
  formSlug: string;
  format: 'csv' | 'xlsx';
  filters?: Record<string, unknown>;
  userId: string;
}

const s3Client = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: env.MINIO_ACCESS_KEY,
    secretAccessKey: env.MINIO_SECRET_KEY,
  },
});

export const formEngineExportWorker = new Worker<FormEngineExportJobData>(
  'form-engine-export',
  async (job) => {
    const { jobId, formDefinitionId, formSlug, format, filters, userId } = job.data;

    await job.updateProgress(10);

    await prisma.form_export_job.update({
      where: { id: jobId },
      data: { status: 'running' },
    });

    await job.updateProgress(20);

    try {
      const pivotMeta = await prisma.form_pivot_meta.findUnique({
        where: { formDefinitionId },
      });

      let headers: string[];
      let rows: string[][];

      if (pivotMeta && pivotMeta.refreshStatus === 'ok') {
        const result = await queryPivotView(pivotMeta.viewName, filters);
        headers = result.headers;
        rows = result.rows;
      } else {
        const result = await queryEAV(formDefinitionId, filters);
        headers = result.headers;
        rows = result.rows;
      }

      await job.updateProgress(60);

      let buffer: Buffer;
      let contentType: string;
      let extension: string;

      if (format === 'csv') {
        buffer = generateCSV(headers, rows);
        contentType = 'text/csv';
        extension = 'csv';
      } else {
        buffer = await generateXLSX(headers, rows, formSlug);
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        extension = 'xlsx';
      }

      await job.updateProgress(80);

      const storageKey = `form-exports/${jobId}.${extension}`;
      await s3Client.send(
        new PutObjectCommand({
          Bucket: env.MINIO_BUCKET,
          Key: storageKey,
          Body: buffer,
          ContentType: contentType,
        }),
      );

      await job.updateProgress(90);

      await prisma.form_export_job.update({
        where: { id: jobId },
        data: {
          status: 'done',
          storageKey,
          rowCount: rows.length,
          completedAt: new Date(),
        },
      });

      await job.updateProgress(100);

      hub.emit(`user:${userId}`, 'job:done', {
        jobId: job.id,
        queue: 'form-engine-export',
        result: { jobId, storageKey, rowCount: rows.length },
      });

      logger.info({ jobId, formSlug, format, rowCount: rows.length }, 'export done');
    } catch (err) {
      await prisma.form_export_job.update({
        where: { id: jobId },
        data: {
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : String(err),
        },
      });

      hub.emit(`user:${userId}`, 'job:failed', {
        jobId: job.id,
        queue: 'form-engine-export',
        error: err instanceof Error ? err.message : String(err),
      });

      throw err;
    }
  },
  { connection: redis, concurrency: 1 },
);

formEngineExportWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'form-engine-export job failed');
});

const VIEW_NAME_REGEX = /^[a-z0-9_]{1,60}$/;

async function queryPivotView(
  viewName: string,
  filters?: Record<string, unknown>,
): Promise<{ headers: string[]; rows: string[][] }> {
  if (!VIEW_NAME_REGEX.test(viewName)) throw new Error(`Invalid view name: ${viewName}`);

  const whereClauses: string[] = [];
  if (typeof filters?.status === 'string') whereClauses.push(`status = '${filters.status}'`);
  if (typeof filters?.from === 'string') whereClauses.push(`submitted_at >= '${filters.from}'`);
  if (typeof filters?.to === 'string') whereClauses.push(`submitted_at <= '${filters.to}'`);

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await prisma.$queryRawUnsafe<any[]>(
    `SELECT * FROM "${viewName}" ${whereSql} ORDER BY submitted_at DESC`,
  );

  if (rows.length === 0) return { headers: [], rows: [] };

  const headers = Object.keys(rows[0] as object);
  const dataRows = rows.map(row =>
    headers.map(h => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const val = (row as Record<string, any>)[h];
      if (val === null || val === undefined) return '';
      if (val instanceof Date) return val.toISOString();
      return String(val);
    }),
  );

  return { headers, rows: dataRows };
}

async function queryEAV(
  formDefinitionId: string,
  filters?: Record<string, unknown>,
): Promise<{ headers: string[]; rows: string[][] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = { formDefinitionId };
  if (typeof filters?.status === 'string') where.status = filters.status;
  if (filters?.from || filters?.to) {
    where.submittedAt = {};
    if (typeof filters.from === 'string') where.submittedAt.gte = new Date(filters.from);
    if (typeof filters.to === 'string') where.submittedAt.lte = new Date(filters.to);
  }

  const responses = await prisma.form_response.findMany({
    where,
    orderBy: { submittedAt: 'desc' },
  });

  const responseIds = responses.map(r => r.id);
  const fieldValues = await prisma.form_field_value.findMany({
    where: { responseId: { in: responseIds } },
  });

  const fieldKeys = [...new Set(fieldValues.map(fv => fv.fieldKey))];
  const valueMap = new Map<string, Map<string, string>>();
  for (const fv of fieldValues) {
    if (!valueMap.has(fv.responseId)) valueMap.set(fv.responseId, new Map());
    valueMap.get(fv.responseId)!.set(fv.fieldKey, fv.valueText ?? '');
  }

  const headers = ['response_id', 'submitted_at', 'user_id', 'status', ...fieldKeys];
  const dataRows = responses.map(r => {
    const vals = valueMap.get(r.id) ?? new Map();
    return headers.map(h => {
      if (h === 'response_id') return r.id;
      if (h === 'submitted_at') return r.submittedAt.toISOString();
      if (h === 'user_id') return r.userId ?? '';
      if (h === 'status') return r.status;
      return vals.get(h) ?? '';
    });
  });

  return { headers, rows: dataRows };
}

function generateCSV(headers: string[], rows: string[][]): Buffer {
  const escapeCsv = (val: string): string => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const lines = [headers.map(escapeCsv).join(',')];
  for (const row of rows) lines.push(row.map(escapeCsv).join(','));
  return Buffer.from(lines.join('\n'), 'utf-8');
}

async function generateXLSX(
  headers: string[],
  rows: string[][],
  formSlug: string,
): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const ExcelJS = require('exceljs');
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment
  const workbook = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment
  const worksheet = workbook.addWorksheet(formSlug.slice(0, 31));
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  worksheet.addRow(headers);
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  worksheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    worksheet.addRow(row);
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  return workbook.xlsx.writeBuffer() as Promise<Buffer>;
}
