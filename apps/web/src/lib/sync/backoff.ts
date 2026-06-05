// Exponential backoff with jitter for the sync retry queue (SYN-003).
//
// The engine bumps `attempts` on every failed flush and parks the op until
// `Date.now() >= nextAttemptAt`. The delay schedule grows roughly
// geometrically so a transient blip retries fast (~1s) while a sustained
// outage backs off to hourly, capped at MAX_BACKOFF_MS.
//
// Schedule (base, before jitter), keyed by attempt number (1-based):
//   1 → 1s, 2 → 5s, 3 → 30s, 4 → 2m, 5 → 10m, 6+ → 1h
// Each delay is multiplied by a ±JITTER_RATIO random factor so a fleet of
// devices coming back online together does not stampede the server.

/** Hard ceiling on any single backoff delay (1 hour). */
export const MAX_BACKOFF_MS = 60 * 60_000;

/** Fractional jitter applied symmetrically around the base delay. */
export const JITTER_RATIO = 0.2;

/** Base delays (ms) indexed by attempt-1. Attempt 6+ clamps to the last entry. */
const BASE_DELAYS_MS = [
  1_000, // attempt 1 → 1s
  5_000, // attempt 2 → 5s
  30_000, // attempt 3 → 30s
  120_000, // attempt 4 → 2m
  600_000, // attempt 5 → 10m
  3_600_000, // attempt 6+ → 1h
] as const;

/** The deterministic base delay for an attempt (no jitter), clamped + capped. */
export function baseBackoff(attempt: number): number {
  const idx = Math.max(0, Math.min(attempt - 1, BASE_DELAYS_MS.length - 1));
  return Math.min(BASE_DELAYS_MS[idx] ?? MAX_BACKOFF_MS, MAX_BACKOFF_MS);
}

/**
 * Backoff delay (ms) for the given attempt with ±{@link JITTER_RATIO} jitter.
 * `rng` defaults to `Math.random`; injectable for deterministic tests.
 */
export function computeBackoff(attempt: number, rng: () => number = Math.random): number {
  const base = baseBackoff(attempt);
  // jitterFactor ∈ [1 - JITTER_RATIO, 1 + JITTER_RATIO]
  const jitterFactor = 1 + (rng() * 2 - 1) * JITTER_RATIO;
  return Math.min(Math.round(base * jitterFactor), MAX_BACKOFF_MS);
}
