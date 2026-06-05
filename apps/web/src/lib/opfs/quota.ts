'use client';

// OPFS storage quota policy (UPL-006).
//
// Before staging a file offline, the upload flow consults the StorageManager
// quota so it never fills the OPFS and bricks the app. The verdict drives the
// `<StorageQuotaBanner />` and can gate a pick: `block` refuses (with a free-up
// CTA), `warn` allows but nudges, `ok` is silent.

/** Hard floor of free space we keep available after a staged file (10 MB). */
export const BLOCK_THRESHOLD_BYTES = 10 * 1024 * 1024;
/** Free-space level below which we warn (non-blocking) (50 MB). */
export const WARN_THRESHOLD_BYTES = 50 * 1024 * 1024;

export interface QuotaEstimate {
  usage: number;
  quota: number;
  /** Bytes still available (quota - usage); `Infinity` when unknown. */
  free: number;
}

export type QuotaVerdict = 'ok' | 'warn' | 'block';

/**
 * Read the current storage estimate. When `navigator.storage.estimate` is
 * unavailable we return unbounded free space so the feature degrades to "allow"
 * rather than blocking every upload on unsupported browsers.
 */
export async function checkQuota(): Promise<QuotaEstimate> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usage: 0, quota: 0, free: Number.POSITIVE_INFINITY };
  }
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usage, quota, free: quota - usage };
}

/**
 * Verdict for staging a `fileSize`-byte file given `freeBytes` of headroom.
 *   - block: staging would leave < {@link BLOCK_THRESHOLD_BYTES} free.
 *   - warn:  current free space is below {@link WARN_THRESHOLD_BYTES}.
 *   - ok:    plenty of room.
 */
export function verdictFor(freeBytes: number, fileSize: number): QuotaVerdict {
  const after = freeBytes - fileSize;
  if (after < BLOCK_THRESHOLD_BYTES) return 'block';
  if (freeBytes < WARN_THRESHOLD_BYTES) return 'warn';
  return 'ok';
}

/** Convenience: read the estimate and return the verdict for `fileSize`. */
export async function verdictForFile(fileSize: number): Promise<QuotaVerdict> {
  const { free } = await checkQuota();
  return verdictFor(free, fileSize);
}

/** Standalone verdict for the ambient banner (no specific file in flight). */
export function ambientVerdict(freeBytes: number): QuotaVerdict {
  if (freeBytes < BLOCK_THRESHOLD_BYTES) return 'block';
  if (freeBytes < WARN_THRESHOLD_BYTES) return 'warn';
  return 'ok';
}
