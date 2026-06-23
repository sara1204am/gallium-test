// Search telemetry (Phase 7) — structured pino events, fire-and-forget, off the
// critical path. We never log the raw term next to user identifiers (PII): only
// a short hash plus aggregate counts/metadata. This mirrors the existing
// `search.semantic` log line and reuses ctx.logger as the telemetry substrate.

import { createHash } from 'node:crypto';
import type { Logger } from 'pino';

/** Stable, non-reversible term fingerprint for correlating without leaking PII. */
export function termHash(term: string): string {
  return createHash('sha256').update(term.trim().toLowerCase()).digest('hex').slice(0, 12);
}

export interface QueryTelemetry {
  term: string;
  total: number;
  types: string[] | null;
  cached: boolean;
  durationMs: number;
}

/** Emit `search.query` and, when empty, `search.empty`. Never throws. */
export function logSearchQuery(logger: Logger, t: QueryTelemetry): void {
  try {
    const base = {
      qh: termHash(t.term),
      qlen: t.term.trim().length,
      total: t.total,
      types: t.types ?? 'all',
      cached: t.cached,
      ms: t.durationMs,
    };
    logger.info(base, 'search.query');
    if (t.total === 0) logger.info(base, 'search.empty');
  } catch {
    // Telemetry is best-effort.
  }
}

/** Emit `search.semantic_used`. Never throws. */
export function logSemanticUsed(
  logger: Logger,
  t: { term: string; hits: number; durationMs: number },
): void {
  try {
    logger.info(
      { qh: termHash(t.term), qlen: t.term.trim().length, hits: t.hits, ms: t.durationMs },
      'search.semantic_used',
    );
  } catch {
    // Best-effort.
  }
}
