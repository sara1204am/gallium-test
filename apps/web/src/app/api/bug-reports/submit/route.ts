import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { createBugReportService } from '@/server/services/bug-report.service';
import { bugReportSubmitMetaSchema } from '@/server/http/schemas/bug-reports';
import { storage } from '@/server/storage';
import { bugReportAiQueue } from '@/server/queues/bug-report-ai.queue';

export const POST = withAuth(async ({ req, ctx }) => {
  const formData = await req.formData();
  const metaRaw = formData.get('meta');
  if (!metaRaw || typeof metaRaw !== 'string') {
    return NextResponse.json(
      { error: { code: 'validation_error', details: ['meta is required'] } },
      { status: 422 },
    );
  }

  let meta: unknown;
  try {
    meta = JSON.parse(metaRaw);
  } catch {
    return NextResponse.json(
      { error: { code: 'validation_error', details: ['meta must be valid JSON'] } },
      { status: 422 },
    );
  }

  const parsed = bugReportSubmitMetaSchema.safeParse(meta);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'validation_error', details: parsed.error.issues } },
      { status: 422 },
    );
  }

  const screenshot = formData.get('screenshot') as File | null;
  const video = formData.get('video') as File | null;

  const report = await createBugReportService(
    { prisma: ctx.prisma, userId: ctx.user!.id },
    {
      userId: ctx.user!.id,
      title: parsed.data.title,
      description: parsed.data.description,
      steps: parsed.data.steps,
      severity: parsed.data.severity as string,
      pageUrl: parsed.data.pageUrl,
      userAgent: parsed.data.userAgent,
      recentActions: parsed.data.recentActions as unknown,
      consoleErrors: parsed.data.consoleErrors as unknown,
    },
  );

  const timestamp = Date.now();

  if (screenshot && screenshot.size > 0) {
    const screenshotKey = `bug-reports/${report.id}/screenshot-${timestamp}.png`;
    try {
      const buffer = Buffer.from(await screenshot.arrayBuffer());
      await storage.put(screenshotKey, buffer, 'image/png');
    } catch {
      // MinIO upload failure is non-fatal — report is already saved
    }
  }

  if (video && video.size > 0) {
    const recordingKey = `bug-reports/${report.id}/recording-${timestamp}.webm`;
    try {
      const buffer = Buffer.from(await video.arrayBuffer());
      await storage.put(recordingKey, buffer, 'video/webm');
    } catch {
      // MinIO upload failure is non-fatal — report is already saved
    }
  }

  // Enqueue AI job
  await bugReportAiQueue.add('bug-report-ai', { bugReportId: report.id });

  return NextResponse.json({ id: report.id }, { status: 200 });
});
