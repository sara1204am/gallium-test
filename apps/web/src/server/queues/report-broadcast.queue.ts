import { Queue } from 'bullmq';
import type { CanvasState } from '@ga10/shared';
import { bullmqConnection } from '@/server/redis';

export interface ReportBroadcastJobData {
  broadcastId: string;
  recipientId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  // Localized, render-ready canvas (authored labels resolved to the creator's
  // locale). Forwarded to the report-generate job so the recipient's output is
  // translated. Absent when no template canvas / no locale was available.
  canvas?: CanvasState;
  delivery: Record<string, unknown>;
}

export const reportBroadcastQueue = new Queue<ReportBroadcastJobData>('report-broadcast', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 7 * 86400 },
    removeOnFail: { age: 30 * 86400 },
  },
});
