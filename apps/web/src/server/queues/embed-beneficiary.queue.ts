import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface EmbedBeneficiaryJobData {
  beneficiaryId: string;
}

export const embedBeneficiaryQueue = new Queue<EmbedBeneficiaryJobData>('embed-beneficiary', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
