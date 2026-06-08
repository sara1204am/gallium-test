/**
 * AI tone-check service — enqueues the worker job per lang. The job samples up
 * to 200 values, calls `tonePrompt`, persists `translation_ai_report`
 * (`checkType: tone:<lang>`), caches in Redis, and emits AI_CHECK_DONE.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@/server/http/context';
import { enqueueCheckTone } from '@/server/queues/translation-ai.queue';

export class CheckToneService {
  constructor(private ctx: RequestContext) {}

  async enqueue(lang: string): Promise<{ batchId: string; jobId: string }> {
    const batchId = randomUUID();
    const userId = this.ctx.user?.id ?? 'system';
    const job = await enqueueCheckTone({ batchId, lang, userId });
    return { batchId, jobId: job.id ?? batchId };
  }
}
