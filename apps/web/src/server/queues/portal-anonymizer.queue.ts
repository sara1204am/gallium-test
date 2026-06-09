import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

/** Payload sent when the portal anonymizer sweep is triggered manually
 *  (normally runs as a scheduler job, but can be forced via the worker
 *  admin UI or integration tests). Empty payload — the job scans all
 *  qualifying beneficiaries itself. */
export interface PortalAnonymizerJobData {
  /** Optional: restrict run to a single beneficiary (testing / manual trigger). */
  beneficiaryId?: string;
}

export const portalAnonymizerQueue = new Queue<PortalAnonymizerJobData>(
  'portal-anonymizer',
  {
    connection: bullmqConnection.connection,
    defaultJobOptions: {
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  },
);
