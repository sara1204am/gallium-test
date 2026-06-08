/**
 * AI placeholder-integrity check — enqueues the BullMQ job. The job fans across
 * keys, persists results in `translation_ai_report`, and emits `AI_CHECK_DONE`.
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

  async latestReport() {
    return this.ctx.prisma.translation_ai_report.findFirst({
      where: { checkType: 'placeholders' },
      orderBy: { ranAt: 'desc' },
    });
  }
}
