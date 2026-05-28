/**
 * AI Reports service — Phase 4.
 *
 * Aggregates `translation_ai_report` rows for the AI Reports page (one card
 * per checkType, "Re-run" action enqueues the matching worker job).
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import * as repo from '@/server/repositories/translations/ai-reports.repo';
import {
  enqueueCheckPlaceholders,
  enqueueCheckTone,
  enqueueRunAllChecks,
} from '@/server/queues/translation-ai.queue';
import { CheckGlossaryService } from './ai/check-glossary.service';
import { CheckLengthsService } from './ai/check-lengths.service';

export interface AIReportDTO {
  id: string;
  checkType: string;
  results: unknown;
  summary: unknown;
  ranAt: string;
  ranBy: string | null;
}

interface AIReportRow {
  id: string;
  checkType: string;
  results: unknown;
  summary: unknown;
  ranAt: Date;
  ranBy: string | null;
}

function toDto(r: AIReportRow): AIReportDTO {
  return {
    id: r.id,
    checkType: r.checkType,
    results: r.results,
    summary: r.summary,
    ranAt: r.ranAt.toISOString(),
    ranBy: r.ranBy,
  };
}

export class AIReportsService {
  constructor(private ctx: RequestContext) {}

  async listLatest(): Promise<AIReportDTO[]> {
    const rows = await repo.listLatestPerCheckType(this.ctx.prisma);
    return rows.map((r) => toDto(r as unknown as AIReportRow));
  }

  async get(id: string): Promise<AIReportDTO> {
    const r = await repo.getReport(this.ctx.prisma, id);
    if (!r) throw new NotFoundError('report_not_found');
    return toDto(r as unknown as AIReportRow);
  }

  /**
   * Enqueue the worker job (or run the sync ones inline) matching the
   * checkType. Returns either `{ jobId, batchId }` for async work or
   * `{ reportId }` for sync.
   */
  async rerun(checkType: string): Promise<{
    kind: 'async' | 'sync';
    jobId?: string;
    batchId?: string;
    reportId?: string;
  }> {
    const userId = this.ctx.user?.id ?? 'system';
    if (checkType === 'placeholders') {
      const batchId = randomUUID();
      const job = await enqueueCheckPlaceholders({ batchId, userId });
      return { kind: 'async', jobId: job.id ?? batchId, batchId };
    }
    if (checkType === 'lengths') {
      const out = await new CheckLengthsService(this.ctx).run();
      return { kind: 'sync', reportId: out.reportId };
    }
    if (checkType === 'glossary') {
      const out = await new CheckGlossaryService(this.ctx).run();
      return { kind: 'sync', reportId: out.reportId };
    }
    if (checkType.startsWith('tone:')) {
      const lang = checkType.slice(5);
      if (!lang) throw new BadRequestError('tone_lang_missing');
      const batchId = randomUUID();
      const job = await enqueueCheckTone({ batchId, lang, userId });
      return { kind: 'async', jobId: job.id ?? batchId, batchId };
    }
    if (checkType === 'all') {
      const batchId = randomUUID();
      const job = await enqueueRunAllChecks({ batchId, userId });
      return { kind: 'async', jobId: job.id ?? batchId, batchId };
    }
    throw new BadRequestError('unknown_check_type');
  }
}
