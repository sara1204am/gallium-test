import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bugReportExportQuerySchema } from '@/server/http/schemas/bug-reports';
import { listBugReportsService } from '@/server/services/bug-report.service';
import { bugReportPdfQueue } from '@/server/queues/bug-report-pdf.queue';
import { requireBugReportPermission } from '../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const GET = withAuth(async ({ req, ctx, claims }) => {
  await requireBugReportPermission(claims.roles, 'read');
  const url = new URL(req.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const parsed = bugReportExportQuerySchema.safeParse(params);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  if (parsed.data.format === 'csv') {
    const rows = await listBugReportsService(ctx, {
      status: parsed.data.status,
      severity: parsed.data.severity,
      priority: parsed.data.priority,
      dateFrom: parsed.data.dateFrom,
      dateTo: parsed.data.dateTo,
      hasAssignment: parsed.data.hasAssignment,
      limit: 200,
    });
    const header = [
      'ID',
      'Title',
      'Description',
      'Severity',
      'Priority',
      'Status',
      'Page URL',
      'Created At',
      'Updated At',
      'Assignee Email',
      'User ID',
    ];
    const body = rows.items.map((r) =>
      [
        r.id,
        r.title,
        r.description,
        r.severity,
        r.priority,
        r.status,
        r.pageUrl,
        r.createdAt.toISOString(),
        r.updatedAt.toISOString(),
        r.assigneeEmail,
        r.userId,
      ]
        .map(csvEscape)
        .join(','),
    );
    const csv = [header.join(','), ...body].join('\n');
    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="bug-reports-${today}.csv"`,
      },
    });
  }

  const job = await bugReportPdfQueue.add('bug-report-pdf', {
    type: 'list',
    filters: {
      status: parsed.data.status,
      severity: parsed.data.severity,
      priority: parsed.data.priority,
      dateFrom: parsed.data.dateFrom,
      dateTo: parsed.data.dateTo,
      hasAssignment: parsed.data.hasAssignment,
    },
    ids: parsed.data.ids ? parsed.data.ids.split(',') : undefined,
    requestedBy: claims.sub,
  });
  return json({ jobId: String(job.id ?? ''), status: 'queued' });
}, { csrf: false });
