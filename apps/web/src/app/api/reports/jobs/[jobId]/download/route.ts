import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { reportQueue, type ReportJobResult } from '@/server/queues/report.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(async ({ params }) => {
  const { jobId } = params;
  const job = await reportQueue.getJob(jobId);
  if (!job) throw new NotFoundError('job_not_found');

  const state = await job.getState();
  if (state !== 'completed') throw new ValidationError({ state: ['job not completed yet'] });

  const data = job.returnvalue as ReportJobResult | null;
  if (!data) throw new NotFoundError('job_result_expired');

  const { format } = job.data;
  if (format !== 'csv' && format !== 'xlsx') {
    throw new ValidationError({ format: ['download only available for csv/xlsx'] });
  }

  const rows = data.rows;
  let buffer: Buffer;
  let contentType: string;

  if (format === 'csv') {
    // biome-ignore lint/style/noNonNullAssertion: rows.length > 0 checked, index 0 is defined
    const headers = rows.length > 0 ? Object.keys(rows[0]!) : [];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        headers.map((h) => {
          const v = String(r[h] ?? '');
          return v.includes(',') || v.includes('"') || v.includes('\n')
            ? `"${v.replace(/"/g, '""')}"`
            : v;
        }).join(','),
      ),
    ];
    buffer = Buffer.from(lines.join('\n'), 'utf-8');
    contentType = 'text/csv; charset=utf-8';
  } else {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Report');
    if (rows.length > 0) {
      // biome-ignore lint/style/noNonNullAssertion: rows.length > 0 checked, index 0 is defined
      const headers = Object.keys(rows[0]!);
      ws.columns = headers.map((h) => ({ header: h, key: h, width: 18 }));
      ws.getRow(1).font = { bold: true };
      for (const r of rows) ws.addRow(r);
    }
    buffer = Buffer.from(await wb.xlsx.writeBuffer());
    contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }

  const filename = `report.${format}`;
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'content-type': contentType,
      'content-disposition': `attachment; filename="${filename}"`,
      'content-length': String(buffer.length),
    },
  });
}, { csrf: false });
