/**
 * contact-followup-score.job.ts
 *
 * Recalculates the AI follow-up score for a single contact and persists it
 * back to `address_book.aiScore`.  The score is a simple heuristic until a
 * real ML model is wired in:
 *
 *   - Base: 50
 *   - +20 if consentGiven
 *   - +10 if email present
 *   - +10 if phone present
 *   - +10 if organization present
 *   - −10 per overdue day (capped at −30)
 *   - +5  if lastContactedAt within 30 days
 */
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

interface ContactFollowupScoreJobData {
  contactId: string;
}

export const contactFollowupScoreWorker = new Worker<ContactFollowupScoreJobData>(
  'contact-followup-score',
  async (job) => {
    const { contactId } = job.data;

    const contact = await prisma.address_book.findFirst({
      where: { id: contactId, softDelete: false },
    });
    if (!contact) {
      logger.warn({ contactId }, 'contact-followup-score: contact not found, skipping');
      return;
    }

    await job.updateProgress(30);

    let score = 50;
    if (contact.consentGiven) score += 20;
    if (contact.email) score += 10;
    if (contact.phone) score += 10;
    if (contact.organization) score += 10;

    if (contact.followUpAt) {
      const overdueDays = Math.floor((Date.now() - new Date(contact.followUpAt).getTime()) / 86_400_000);
      if (overdueDays > 0) score -= Math.min(30, overdueDays * 10);
    }

    if (contact.lastContactedAt) {
      const daysSince = (Date.now() - new Date(contact.lastContactedAt).getTime()) / 86_400_000;
      if (daysSince <= 30) score += 5;
    }

    score = Math.max(0, Math.min(100, score));

    await job.updateProgress(80);

    await prisma.address_book.update({
      where: { id: contactId },
      data: { aiScore: score },
    });

    await job.updateProgress(100);
    logger.info({ jobId: job.id, contactId, score }, 'contact-followup-score: done');
  },
  { connection: redis, concurrency: 10 },
);

contactFollowupScoreWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'contact-followup-score: job failed');
});
