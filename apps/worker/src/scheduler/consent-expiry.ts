import { SimpleIntervalJob, Task } from 'toad-scheduler';
import { prisma } from '../prisma';
import { logger } from '../logger';

// Expiry sweep: deactivate active consent agreements whose expiry has passed.
// No notifications are sent (product decision) — subjects/staff re-consent only
// on their next interaction.
async function deactivateExpiredAgreements(): Promise<void> {
  try {
    const res = await prisma.consent_agreement.updateMany({
      where: { isActive: true, expiresAt: { lt: new Date() } },
      data: { isActive: false },
    });
    if (res.count > 0) logger.info({ count: res.count }, 'consent-expiry: deactivated expired agreements');
  } catch (err) {
    logger.error({ err }, 'consent-expiry: failed to deactivate expired agreements');
  }
}

export const consentExpiryJob = new SimpleIntervalJob(
  { hours: 1, runImmediately: false },
  new Task('consent-expiry', () => void deactivateExpiredAgreements()),
);
