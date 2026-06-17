import crypto from 'node:crypto';
import { redis } from '../redis';

// Dedup identical report renders within a broadcast. When M recipients share the
// same effective data (the template doesn't personalize per recipient), the
// rendered+signed PDF is identical — so the first recipient renders and the rest
// reuse that generated report's file instead of re-rendering and re-signing.
//
// Coordination is a single Redis key per (broadcast, render content):
//   - value 'PENDING'  → a render is in flight (the claimer is producing it)
//   - value JSON       → the finished result (reuse it)
//   - missing          → nobody has claimed it (claim and render)
// Scoped to the broadcastId so provenance stays within one batch.

const PENDING = 'PENDING';
const TTL_SECONDS = 600; // covers a broadcast batch
const POLL_INTERVAL_MS = 500;
const POLL_MAX_MS = 300_000; // give up waiting after 5 min and render ourselves

export interface RenderResult {
  generatedReportId: string;
  filePath: string | null;
  hash: string | null;
}

export function renderDedupKey(
  broadcastId: string,
  output: string,
  canvas: unknown,
  resolvedData: Record<string, unknown[]>,
): string {
  const h = crypto
    .createHash('sha1')
    .update(JSON.stringify({ output, canvas: canvas ?? null, resolvedData }))
    .digest('hex');
  return `rptbcastrender:${broadcastId}:${h}`;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type ClaimOutcome = { mode: 'render' } | { mode: 'reuse'; result: RenderResult };

/**
 * Claim the right to render, or wait for another worker's in-flight render and
 * reuse it. Returns `{mode:'render'}` when this caller must render (and then call
 * `publishRenderResult`/`releaseRender`), or `{mode:'reuse', result}` to skip.
 */
export async function claimOrWaitRender(key: string): Promise<ClaimOutcome> {
  // Atomic claim: only the first caller gets 'OK'.
  const claimed = await redis.set(key, PENDING, 'EX', TTL_SECONDS, 'NX');
  if (claimed === 'OK') return { mode: 'render' };

  const deadline = Date.now() + POLL_MAX_MS;
  while (Date.now() < deadline) {
    const raw = await redis.get(key);
    if (raw === null) {
      // The in-flight render failed/expired and released the key — try to claim.
      const reclaimed = await redis.set(key, PENDING, 'EX', TTL_SECONDS, 'NX');
      if (reclaimed === 'OK') return { mode: 'render' };
      continue; // someone else reclaimed; keep waiting
    }
    if (raw !== PENDING) {
      try {
        return { mode: 'reuse', result: JSON.parse(raw) as RenderResult };
      } catch {
        break; // corrupt value → fall through to render
      }
    }
    await sleep(POLL_INTERVAL_MS);
  }

  // Timed out waiting — render ourselves (best effort; refresh the claim).
  await redis.set(key, PENDING, 'EX', TTL_SECONDS);
  return { mode: 'render' };
}

/** Publish the finished render so waiting recipients reuse it. */
export async function publishRenderResult(key: string, result: RenderResult): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(result), 'EX', TTL_SECONDS);
  } catch {
    /* best effort */
  }
}

/** Release the claim on render failure so a waiting recipient can render instead. */
export async function releaseRender(key: string): Promise<void> {
  try {
    await redis.del(key);
  } catch {
    /* best effort */
  }
}
