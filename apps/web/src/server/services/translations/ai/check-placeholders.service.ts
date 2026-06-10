/**
 * AI placeholder-integrity check — enqueues the BullMQ job. The job fans across
 * keys and emits an `AI_CHECK_DONE` notification with the issue count.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@/server/http/context';
import { enqueueCheckPlaceholders } from '@/server/queues/translation-ai.queue';

export class CheckPlaceholdersService {
  constructor(private ctx: RequestContext) {}

  async enqueue(): Promise<{ batchId: string; jobId: string }> {
    const batchId = randomUUID();
    const userId = this.ctx.user?.id ?? 'system';
    const job = await enqueueCheckPlaceholders({ batchId, userId });
    return { batchId, jobId: job.id ?? batchId };
  }
}
