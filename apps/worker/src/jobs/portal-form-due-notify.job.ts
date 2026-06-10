// Portal v2 — 24-hour form-due notification job.
//
// Finds beneficiary_form_assignment rows with:
//   - status = 'pending'
//   - dueAt BETWEEN now AND now + 24h
//
// Avoids double-sending by checking whether a portal_notification of
// type='form_due' already exists for the same assignment id (stored in the
// `link` field as the deduplication key — no schema migration required).
//
// Runs as a scheduler job every 6 hours.
import { Queue } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

// Worker-side email queue producer — same queue name as the consumer.
const emailQueue = new Queue('email', { connection: redis });

const DEDUP_PREFIX = 'form_due:';
const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function runPortalFormDueNotify(): Promise<void> {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + WINDOW_MS);

  let assignments: Array<{
    id: string;
    beneficiaryId: string;
    dueAt: Date | null;
    beneficiary: {
      email: string | null;
      firstName: string | null;
      preferredLanguage: string | null;
    };
    formDefinition: { name: string };
  }>;

  try {
    assignments = await prisma.beneficiary_form_assignment.findMany({
      where: {
        status: 'pending',
        dueAt: { gte: now, lte: windowEnd },
      },
      select: {
        id: true,
        beneficiaryId: true,
        dueAt: true,
        beneficiary: {
          select: {
            email: true,
            firstName: true,
            preferredLanguage: true,
          },
        },
        formDefinition: { select: { name: true } },
      },
    });
  } catch (err) {
    logger.error({ err }, 'portal-form-due-notify: failed to query assignments');
    return;
  }

  if (assignments.length === 0) return;

  // Build a set of already-notified assignment ids to avoid double-send.
  const dedupLinks = assignments.map((a) => `${DEDUP_PREFIX}${a.id}`);
  let alreadyNotified: Set<string>;
  try {
    const existing = await prisma.portal_notification.findMany({
      where: {
        type: 'form_due',
        link: { in: dedupLinks },
      },
      select: { link: true },
    });
    alreadyNotified = new Set(existing.map((n) => n.link ?? ''));
  } catch (err) {
    logger.error({ err }, 'portal-form-due-notify: failed to query dedup notifications');
    return;
  }

  let sent = 0;
  for (const assignment of assignments) {
    const dedupKey = `${DEDUP_PREFIX}${assignment.id}`;
    if (alreadyNotified.has(dedupKey)) continue;

    const { beneficiary, formDefinition, dueAt } = assignment;
    const dueDateStr = dueAt ? dueAt.toISOString().split('T')[0] : 'soon';
    const greeting = beneficiary.firstName ? `Hi ${beneficiary.firstName},` : 'Hi,';
    const subject = `Reminder: form "${formDefinition.name}" is due soon`;
    const text = [
      greeting,
      '',
      `This is a reminder that the form "${formDefinition.name}" is due on ${dueDateStr}.`,
      '',
      'Please log in to your beneficiary portal to complete it.',
      '',
      '— Gallium',
    ].join('\n');
    const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${greeting}</p>
<p>This is a reminder that the form <strong>${formDefinition.name}</strong> is due on <strong>${dueDateStr}</strong>.</p>
<p>Please log in to your beneficiary portal to complete it.</p>
<p>— Gallium</p>
</body></html>`;

    try {
      // Create the dedup notification first so a crash on email enqueue doesn't
      // leave us without the dedup record.
      await prisma.portal_notification.create({
        data: {
          beneficiaryId: assignment.beneficiaryId,
          type: 'form_due',
          title: `Form due soon: ${formDefinition.name}`,
          body: `Your form "${formDefinition.name}" is due on ${dueDateStr}.`,
          link: dedupKey,
        },
      });

      // Queue email only if the beneficiary has an email address.
      if (beneficiary.email) {
        await emailQueue.add('send', {
          to: beneficiary.email,
          subject,
          text,
          html,
        });
      }

      sent++;
    } catch (err) {
      logger.error(
        { err, assignmentId: assignment.id, beneficiaryId: assignment.beneficiaryId },
        'portal-form-due-notify: failed to send notification for assignment',
      );
    }
  }

  if (sent > 0) {
    logger.info({ sent }, 'portal-form-due-notify: notifications sent');
  }
}
