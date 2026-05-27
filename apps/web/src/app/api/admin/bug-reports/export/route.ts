import { NextResponse } from 'next/server';
import { Queue } from 'bullmq';
import { withAuth } from '@/server/http/with-auth';
import { listBugReportsService } from '@/server/services/bug-report.service';
import { bugReportExportQuerySchema } from '@/server/http/schemas/bug-reports';
import { bullmqConnection } from '@/server/redis';

const bugReportPdfQueue = new Queue('bug-report-pdf', {
  connection: bullmqConnection.connection,
});

function toCsv(rows: unknown[], columns: string[]): string {
  const header = columns.join(',');
  const body = rows
    .map((row) =>
      columns
        .map((c) => JSON.stringify((row as Record<string, unknown>)[c] ?? ''))
        .join(','),
    )
    .join('\n');
  return header + '\n' + body;
}

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const raw: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    raw[key] = value;
  });

  const parsed = bugReportExportQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: parsed.error.issues } },
      { status: 422 },
    );
  }

  const { format, ...filters } = parsed.data;
  const result = await listBugReportsService(
    { prisma: ctx.prisma, userId: ctx.user!.id, roles: ctx.user!.roles },
    filters,
  );

  if (format === 'csv') {
    const columns = [
      'id',
      'title',
      'description',
      'severity',
      'status',
      'priority',
      'createdAt',
      'updatedAt',
    ];
    const csv = toCsv(result.rows, columns);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="bug-reports.csv"',
      },
    });
  }

  const job = await bugReportPdfQueue.add('bug-report-batch-pdf', {
    type: 'batch',
    filters,
    requestedBy: ctx.user!.id,
  });
  return NextResponse.json({ jobId: job.id, status: 'queued' });
}, { csrf: false, roles: ['admin', 'superadmin'] });
