/**
 * Glossary AI builder — Phase 4.
 *
 * Enqueues a `glossary-ai-build` worker job that scans the existing translation
 * corpus, asks the AI model to extract candidate terminology (with per-language
 * translations sampled from real values), and stages the result in Redis under
 * `tm:glossary-build:{batchId}` for the review UI to consume.
 *
 * The worker mirrors the bulk-review staging pattern so the UI flow is:
 *   POST /api/translations/glossary/ai-build  →  { batchId, jobId }
 *   Poll job status, then GET /api/translations/glossary/ai-build/{batchId}
 *   POST same path with approved subset → creates entries.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@/server/http/context';
import { enqueueGlossaryAiBuild } from '@/server/queues/translation-ai.queue';

export interface GlossaryBuildCandidate {
  /** Stable id `gloss:{slug}`. */
  id: string;
  term: string;
  /** Optional concise description suggested by the AI. */
  description: string;
  /** Per-lang suggested canonical translations. */
  translations: Record<string, string>;
  /** Sample of keyPaths where the term appears (for context). */
  occurrences: string[];
}

export interface GlossaryBuildBatch {
  batchId: string;
  createdAt: string;
  createdBy: string;
  candidates: GlossaryBuildCandidate[];
}

const PREFIX = 'tm:glossary-build:';
const TTL_SEC = 30 * 60;

export class GlossaryAiBuildService {
  constructor(private ctx: RequestContext) {}

  async enqueue(): Promise<{ batchId: string; jobId: string }> {
    const batchId = randomUUID();
    const userId = this.ctx.user?.id ?? 'system';
    const job = await enqueueGlossaryAiBuild({ batchId, userId });
    return { batchId, jobId: job.id ?? batchId };
  }

  async getBatch(batchId: string): Promise<GlossaryBuildBatch | null> {
    const raw = await this.ctx.redis.get(PREFIX + batchId);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as GlossaryBuildBatch;
    } catch {
      return null;
    }
  }
}

/** Worker-side save helper (intentionally exported for parity with bulk-review-store). */
export const GLOSSARY_BUILD_PREFIX = PREFIX;
export const GLOSSARY_BUILD_TTL_SEC = TTL_SEC;
