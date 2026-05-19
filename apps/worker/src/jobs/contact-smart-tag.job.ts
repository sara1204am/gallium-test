/**
 * contact-smart-tag.job.ts
 *
 * Uses the LLM to suggest tags for a contact based on their notes, job, and
 * organization, then appends any novel suggestions to `address_book.tags`.
 */
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { complete } from '../ai/llm';

interface ContactSmartTagJobData {
  contactId: string;
}

const MAX_NEW_TAGS = 5;

export const contactSmartTagWorker = new Worker<ContactSmartTagJobData>(
  'contact-smart-tag',
  async (job) => {
    const { contactId } = job.data;

    const contact = await prisma.address_book.findFirst({
      where: { id: contactId, softDelete: false },
    });
    if (!contact) {
      logger.warn({ contactId }, 'contact-smart-tag: contact not found, skipping');
      return;
    }

    await job.updateProgress(20);

    const existingTags: string[] = Array.isArray(contact.tags)
      ? (contact.tags as string[])
      : [];

    const context = [
      contact.organization && `Organization: ${contact.organization}`,
      contact.jobCt && `Job: ${contact.jobCt}`,
      contact.notes && `Notes: ${contact.notes}`,
      contact.contactTypeCt && `Contact type: ${contact.contactTypeCt}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (!context.trim()) {
      logger.info({ contactId }, 'contact-smart-tag: no content to tag, skipping');
      return;
    }

    await job.updateProgress(40);

    let suggested: string[] = [];
    try {
      const raw = await complete({
        system: `You are a CRM tagging assistant. Suggest up to ${MAX_NEW_TAGS} short, lowercase tags (single words or hyphenated phrases). Return ONLY a JSON array of strings. Do not include tags already in: ${JSON.stringify(existingTags)}.`,
        user: context,
        json: false,
      });
      const match = raw.match(/\[.*?\]/s);
      if (match) suggested = JSON.parse(match[0]) as string[];
    } catch (err) {
      logger.warn({ err, contactId }, 'contact-smart-tag: LLM parse error, skipping');
      return;
    }

    await job.updateProgress(80);

    const newTags = suggested
      .filter((t) => typeof t === 'string' && t.trim().length > 0 && !existingTags.includes(t))
      .slice(0, MAX_NEW_TAGS);

    if (newTags.length === 0) {
      logger.info({ contactId }, 'contact-smart-tag: no new tags suggested');
      return;
    }

    await prisma.address_book.update({
      where: { id: contactId },
      data: { tags: [...existingTags, ...newTags] },
    });

    await job.updateProgress(100);
    logger.info({ jobId: job.id, contactId, newTags }, 'contact-smart-tag: done');
  },
  { connection: redis, concurrency: 5 },
);

contactSmartTagWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'contact-smart-tag: job failed');
});
