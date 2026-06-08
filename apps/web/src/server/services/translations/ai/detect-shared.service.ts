/**
 * AI detect-shared service — enqueues the BullMQ job. The job calls the prompt
 * across all base-lang values, stores results in Redis, and emits a
 * `SHARED_SUGGESTION` notification.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@/server/http/context';
import { enqueueDetectShared } from '@/server/queues/translation-ai.queue';

export class DetectSharedService {
  constructor(private ctx: RequestContext) {}

  async enqueue(): Promise<{ batchId: string; jobId: string }> {
    const batchId = randomUUID();
    const userId = this.ctx.user?.id ?? 'system';
    const job = await enqueueDetectShared({ batchId, userId });
    return { batchId, jobId: job.id ?? batchId };
  }
}
