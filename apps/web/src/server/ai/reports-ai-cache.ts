import { createHash } from 'node:crypto';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { llm } from './client';
import { semanticCacheLookup, semanticCacheStore } from './semantic-cache';

// Cache layer for idempotent NL→output report-AI calls (column suggest, layout,
// cron, formulas …). Two layers:
//   1) exact   — Redis GET by sha1(feature + system + user): instant, no embedding.
//   2) semantic — embedding similarity (≥0.95) for near-identical phrasings.
// On miss, runs the LLM and (when the output looks valid) populates both layers.
// Best-effort: any cache error, or Redis not ready, degrades to a normal LLM call.
// Output is namespaced per feature so a cron query can never match a layout one.

const TTL_SECONDS = 3_600; // 1h, matching the semantic-cache window

function stripFences(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '');
}

/** Cheap validity gate so we never cache non-JSON garbage (all callers use json mode). */
function looksValid(text: string, json: boolean): boolean {
  if (json) {
    try {
      JSON.parse(stripFences(text));
      return true;
    } catch {
      return false;
    }
  }
  return text.trim().length > 0;
}

/** Caller identity for AI spend attribution. `officeId` MUST be set for the spend
 *  to count in the `ai_spend_monthly` view (it filters `office_id IS NOT NULL`). */
export interface CachedCompleteLog {
  userId?: string;
  officeId?: string;
}

export interface CachedCompleteOptions {
  /** Namespace, e.g. 'reports:cron' — keeps features' caches separate. */
  feature: string;
  system: string;
  user: string;
  json?: boolean;
  maxTokens?: number;
  /** Enable the embedding-similarity layer (exact-match always applies). Default true. */
  semantic?: boolean;
  /** When set, real LLM calls (cache misses) are logged to `ai_prompt_log` for cost
   *  tracking. Cache hits incur no spend and are intentionally not logged. */
  log?: CachedCompleteLog;
}

/** Fire-and-forget AI spend logging for report design-time AI. Writes to
 *  `ai_prompt_log`, which the `ai_spend_monthly` materialized view aggregates by
 *  office + month. Never throws — a logging failure must not fail the AI feature. */
function logReportAiSpend(
  log: CachedCompleteLog,
  feature: string,
  model: string,
  usage: { inputTokens: number; outputTokens: number } | undefined,
  durationMs: number,
): void {
  prisma.ai_prompt_log
    .create({
      data: {
        userId: log.userId,
        officeId: log.officeId,
        feature,
        surface: 'web',
        model,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        durationMs,
        status: 'ok',
      },
    })
    .catch((err: unknown) => logger.warn({ err, feature }, 'reports-ai: spend log write failed'));
}

/** Returns the raw completion text, served from cache when possible. */
export async function cachedComplete(opts: CachedCompleteOptions): Promise<string> {
  const { feature, system, user, json = false, maxTokens, semantic = true } = opts;
  const ready = redis.status === 'ready';
  const exactKey = `ai:rptcache:${feature}:${createHash('sha1').update(`${system}\n\n${user}`).digest('hex')}`;
  const semanticQuery = `[${feature}] ${user}`;

  if (ready) {
    try {
      const hit = await redis.get(exactKey);
      if (hit !== null) return hit;
    } catch {
      /* treat as miss */
    }
    if (semantic) {
      try {
        const sim = await semanticCacheLookup(semanticQuery);
        if (sim !== null) {
          void redis.set(exactKey, sim, 'EX', TTL_SECONDS).catch(() => {});
          return sim;
        }
      } catch {
        /* treat as miss */
      }
    }
  }

  const startedAt = Date.now();
  const completion = await llm().complete({ system, user, json, maxTokens });
  const text = completion.text;

  // Only real LLM calls (this miss path) cost money — cache hits returned above
  // do not. Attribute the spend to the caller so it rolls up in ai_spend_monthly.
  if (opts.log) {
    logReportAiSpend(opts.log, feature, completion.model, completion.usage, Date.now() - startedAt);
  }

  if (ready && looksValid(text, json)) {
    void redis.set(exactKey, text, 'EX', TTL_SECONDS).catch(() => {});
    if (semantic) {
      try {
        await semanticCacheStore(semanticQuery, text);
      } catch {
        /* best effort */
      }
    }
  }

  return text;
}
