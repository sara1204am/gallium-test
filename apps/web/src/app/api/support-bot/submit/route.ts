import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { submitMetaSchema } from '@/server/http/schemas/support-bot';
import { storage } from '@/server/storage';
import { helpdeskQueue } from '@/server/queues/helpdesk.queue';
import { bugReportAiQueue } from '@/server/queues/bug-report-ai.queue';
import { env } from '@/server/env';
import { createBugReportService } from '@/server/services/bug-report.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 50 MB hard ceiling — enforced before reading body
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.support-bot'))) {
    throw new ForbiddenError('ai_feature_disabled');
  }

  // Check content-length early before reading the body
  const contentLength = parseInt(req.headers.get('content-length') ?? '0', 10);
  if (contentLength > MAX_TOTAL_BYTES) {
    return NextResponse.json({ error: { code: 'payload_too_large' } }, { status: 413 });
  }

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    throw new ValidationError('expected_multipart');
  }

  const form = await req.formData().catch(() => { throw new ValidationError('invalid_form'); });

  // Validate total byte count (sum of all parts)
  let totalBytes = 0;
  for (const value of form.values()) {
    if (value instanceof Blob) totalBytes += value.size;
    else totalBytes += new TextEncoder().encode(String(value)).length;
  }
  if (totalBytes > MAX_TOTAL_BYTES) {
    return NextResponse.json({ error: { code: 'payload_too_large' } }, { status: 413 });
  }

  const metaRaw = form.get('meta');
  if (!metaRaw || typeof metaRaw !== 'string') {
    throw new ValidationError('missing_meta');
  }
  let parsedMeta: unknown;
  try { parsedMeta = JSON.parse(metaRaw); } catch { throw new ValidationError('invalid_meta_json'); }
  const meta = submitMetaSchema.parse(parsedMeta);

  // Upload screenshot to MinIO (optional)
  let screenshotKey: string | undefined;
  const screenshotBlob = form.get('screenshot');
  if (screenshotBlob instanceof Blob && screenshotBlob.size > 0) {
    screenshotKey = `support-bot/${claims.sub}/${Date.now()}-screenshot.png`;
    const buf = Buffer.from(await screenshotBlob.arrayBuffer());
    await storage.put(screenshotKey, buf, 'image/png');
  }

  // Upload video to MinIO (optional)
  let videoKey: string | undefined;
  const videoBlob = form.get('video');
  if (videoBlob instanceof Blob && videoBlob.size > 0) {
    videoKey = `support-bot/${claims.sub}/${Date.now()}-recording.webm`;
    const buf = Buffer.from(await videoBlob.arrayBuffer());
    await storage.put(videoKey, buf, 'video/webm');
  }

  const job = await helpdeskQueue.add('submit', {
    userId: claims.sub,
    officeId: claims.officeIds?.[0],
    ticket: {
      subject: `[Bug] ${meta.description.slice(0, 80)}`,
      description: buildDescription(meta),
      severity: meta.severity,
      pageUrl: meta.pageUrl,
      userAgent: meta.userAgent,
      qaAnswers: meta.qaAnswers,
    },
    screenshotKey,
    videoKey,
  });

  ctx.logger.info({ jobId: job.id, userId: claims.sub }, 'support-bot: ticket queued');

  // GA10 Task 3 — persist a `bug_report` row so the admin review UI has
  // searchable history. Errors here MUST NOT fail the response; the
  // user-visible behaviour (job enqueued, jobId returned) is unchanged.
  try {
    const persisted = await createBugReportService(ctx, {
      userId: claims.sub,
      description: meta.description,
      severity: meta.severity,
      pageUrl: meta.pageUrl || null,
      userAgent: (req.headers.get('user-agent') || meta.userAgent) || null,
      answers: meta.qaAnswers as unknown as Prisma.InputJsonValue,
      screenshotKey: screenshotKey ?? null,
      recordingKey: videoKey ?? null,
      recentActions: (meta.recentActions ?? []) as unknown as Prisma.InputJsonValue,
      consoleErrors: (meta.consoleErrors ?? []) as unknown as Prisma.InputJsonValue,
      status: 'open',
    });

    // GA10 Bug Reporter AI — fire-and-forget dedupe/priority analysis.
    // Failure to enqueue must not break the submission; worker runs async.
    if (env.QUEUE_BUG_REPORT_AI_ENABLED) {
      try {
        await bugReportAiQueue.add('analyze', { bugReportId: persisted.id });
      } catch (err) {
        ctx.logger.warn({ err, bugReportId: persisted.id }, 'support-bot: bug-report-ai enqueue failed (non-fatal)');
      }
    }
  } catch (err) {
    ctx.logger.error({ err, userId: claims.sub }, 'support-bot: bug_report persist failed (non-fatal)');
  }

  return json({ jobId: job.id });
});

function buildDescription(meta: {
  description: string;
  pageUrl: string;
  userAgent: string;
  qaAnswers: Array<{ question: string; answer: string }>;
}): string {
  const lines: string[] = [
    `**Description:** ${meta.description}`,
    '',
  ];
  if (meta.qaAnswers.length > 0) {
    lines.push('**Additional details:**', '');
    for (const { question, answer } of meta.qaAnswers) {
      lines.push(`*${question}*`, answer, '');
    }
  }
  if (meta.pageUrl) lines.push(`**Page:** ${meta.pageUrl}`);
  if (meta.userAgent) lines.push(`**Agent:** ${meta.userAgent}`);
  return lines.join('\n');
}
