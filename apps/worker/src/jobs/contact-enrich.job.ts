/**
 * contact-enrich.job.ts
 *
 * Handles async contact enrichment triggered by POST /api/address-book/:id/enrich.
 *
 * HONEST STATUS (Fase 9 scaffold):
 * ─────────────────────────────────────────────────────────────────────────────
 * No real provider SDK (Hunter.io, Clearbit, PDL) is integrated in this
 * codebase. The worker env has no HUNTER_API_KEY / CLEARBIT_API_KEY / PDL_API_KEY
 * defined or validated.
 *
 * This job therefore does NOT fabricate enrichment data. Instead it:
 *   1. Verifies the contact exists.
 *   2. Stamps `enrichedJson` with a status marker so the UI can distinguish
 *      "enrichment was attempted" from "never enriched".
 *   3. Logs a clear warning that the provider is not yet configured.
 *
 * When a real provider is wired up:
 *   - Add the API key to `apps/worker/src/env.ts` (HUNTER_API_KEY etc.).
 *   - Replace the `SCAFFOLD: no provider configured` block below with a real
 *     HTTP call to the chosen provider's API.
 *   - Write the provider's response JSON into `enrichedJson` directly.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

interface ContactEnrichJobData {
  contactId: string;
  provider: string;
}

export const contactEnrichWorker = new Worker<ContactEnrichJobData>(
  'contact-enrich',
  async (job) => {
    const { contactId, provider } = job.data;

    const contact = await prisma.address_book.findFirst({
      where: { id: contactId, softDelete: false },
    });
    if (!contact) {
      logger.warn({ contactId }, 'contact-enrich: contact not found, skipping');
      return;
    }

    await job.updateProgress(20);

    // SCAFFOLD: no provider configured — real API call goes here.
    // When provider credentials are available, replace this block with
    // the actual HTTP request (e.g. Hunter.io /v2/email-finder) and
    // write the parsed response into `enrichedJson`.
    logger.warn(
      { jobId: job.id, contactId, provider },
      'contact-enrich: provider not configured — stamping status marker only. ' +
      'Wire a real API key and replace this block to enable live enrichment.',
    );

    await job.updateProgress(60);

    // Stamp a lightweight status object so the UI knows enrichment was attempted.
    // This is intentionally minimal — it is NOT enrichment data, just provenance.
    const statusMarker = {
      _scaffold: true,
      provider,
      attemptedAt: new Date().toISOString(),
      status: 'no_provider_configured',
    };

    await prisma.address_book.update({
      where: { id: contactId },
      data: {
        enrichedJson: statusMarker,
        updatedAt: Date.now() / 1000,
      },
    });

    await job.updateProgress(100);
    logger.info({ jobId: job.id, contactId, provider }, 'contact-enrich: scaffold stamp done');
  },
  { connection: redis, concurrency: 5 },
);

contactEnrichWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'contact-enrich: job failed');
});
