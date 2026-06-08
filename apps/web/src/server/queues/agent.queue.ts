import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface AgentJobData {
  prompt: string;
  userId: string;
  roles?: string[];
  context?: {
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    conversationId?: string;
  };
}

export const agentQueue = new Queue<AgentJobData>('agent', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
