// Notifies the bug reporter when their bug is marked as resolved. Performs:
//   1. In-app notification row (notification model + notificationQueue for WS fan-out).
//   2. Email notification (best-effort via nodemailer wrapper; logs and skips when SMTP unset).
import type { RequestContext } from '../../http/context';
import { notificationQueue } from '../../queues/notification.queue';
import { renderBugResolved } from '../../mailer/templates/bug-resolved';
import { send as sendMail } from '../../mailer';
import { createNotification } from '../../repositories/notification.repository';

export interface ResolvedBugInput {
  bugReportId: string;
  reporterUserId: string;
  title: string;
  description: string;
  reportedAt: Date;
  adminNote?: string;
}

export async function notifyBugResolved(
  ctx: RequestContext,
  input: ResolvedBugInput,
): Promise<void> {
  const link = `/settings/bug-reports/${input.bugReportId}`;
  const inAppTitle = 'Tu reporte de bug ha sido resuelto';
  const inAppBody = `El reporte "${input.title}" fue marcado como resuelto.`;

  try {
    await createNotification(ctx.prisma, {
      userId: input.reporterUserId,
      title: inAppTitle,
      body: inAppBody,
      type: 1,
      link,
    });
  } catch (err) {
    ctx.logger.warn({ err, bugReportId: input.bugReportId }, 'notifyBugResolved: in-app create failed');
  }

  try {
    await notificationQueue.add('notification', {
      userId: input.reporterUserId,
      title: inAppTitle,
      body: inAppBody,
      type: 1,
      link,
    });
  } catch (err) {
    ctx.logger.warn({ err, bugReportId: input.bugReportId }, 'notifyBugResolved: WS dispatch enqueue failed');
  }

  const user = await ctx.prisma.user.findUnique({
    where: { id: input.reporterUserId },
    select: { email: true, firstName: true },
  });
  if (!user?.email) {
    ctx.logger.info({ bugReportId: input.bugReportId }, 'notifyBugResolved: reporter has no email; skipped');
    return;
  }
  const tpl = renderBugResolved({
    firstName: user.firstName,
    title: input.title,
    description: input.description,
    reportedAt: input.reportedAt.toISOString(),
    adminNote: input.adminNote,
  });
  await sendMail({ to: user.email, subject: tpl.subject, text: tpl.text, html: tpl.html });
}
