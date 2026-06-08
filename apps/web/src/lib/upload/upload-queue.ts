// Upload queue drain logic (UPL-004).
//
// The pure, dependency-injected heart of the upload worker. `runTick` drains
// every due `uploadOp` once: presign → read the OPFS blob → PUT it → mark done
// → prune the blob. Transient failures bump `attempts` with exponential backoff;
// after `maxAttempts` the op is dead-lettered. All I/O is injected so this is
// unit-testable without a browser, OPFS, or network.

import type { PresignResponse, UploadOpV2 } from '@ga10/shared';
import { computeBackoff } from '@/lib/sync/backoff';
import type { UploadOpRecordV2 } from '@/lib/db/upload-db';

/** Default retry budget before an op is dead-lettered (matches sync engine). */
export const MAX_UPLOAD_ATTEMPTS = 5;

/** Events the worker emits to the main thread as the queue drains. */
export type UploadQueueEvent =
  | { type: 'upload_progress'; id: string; percent: number }
  | { type: 'upload_done'; id: string }
  | { type: 'upload_error'; id: string; attempts: number }
  | { type: 'upload_dead'; id: string };

/** The I/O surface the tick depends on (injected; mocked in tests). */
export interface UploadQueueDeps {
  isOnline: () => boolean;
  now: () => number;
  listPending: (now: number) => Promise<UploadOpRecordV2[]>;
  markInFlight: (id: string) => Promise<void>;
  markDone: (id: string, opts: { uploadedAt: number }) => Promise<void>;
  markError: (id: string, error: string, attempts: number, delayMs: number) => Promise<void>;
  markDead: (id: string, error: string) => Promise<void>;
  presign: (input: {
    entityType: UploadOpV2['entityType'];
    entityId: string;
    fileName: string;
    fileMime: string;
    fileSize: number;
  }) => Promise<PresignResponse>;
  readBlob: (opfsPath: string) => Promise<ArrayBuffer>;
  deleteBlob: (opfsPath: string) => Promise<void>;
  putBlob: (
    presigned: PresignResponse,
    data: ArrayBuffer,
    onProgress: (percent: number) => void,
  ) => Promise<void>;
  emit: (event: UploadQueueEvent) => void;
  maxAttempts?: number;
  rng?: () => number;
}

/**
 * Drain all due upload ops once. Returns the number of ops that reached a
 * terminal state (done or dead) this tick. Skips entirely when offline.
 */
export async function runTick(deps: UploadQueueDeps): Promise<number> {
  if (!deps.isOnline()) return 0;
  const maxAttempts = deps.maxAttempts ?? MAX_UPLOAD_ATTEMPTS;
  const now = deps.now();
  const pending = await deps.listPending(now);
  let settled = 0;

  for (const op of pending) {
    try {
      await deps.markInFlight(op.id);
      const presigned = await deps.presign({
        entityType: op.entityType,
        entityId: op.entityId,
        fileName: op.fileName,
        fileMime: op.fileMime,
        fileSize: op.fileSize,
      });
      const data = await deps.readBlob(op.opfsPath);
      await deps.putBlob(presigned, data, (percent) => {
        deps.emit({ type: 'upload_progress', id: op.id, percent });
      });
      await deps.markDone(op.id, { uploadedAt: deps.now() });
      await deps.deleteBlob(op.opfsPath);
      deps.emit({ type: 'upload_done', id: op.id });
      settled += 1;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const nextAttempt = op.attempts + 1;
      if (nextAttempt >= maxAttempts) {
        await deps.markDead(op.id, message);
        deps.emit({ type: 'upload_dead', id: op.id });
        settled += 1;
      } else {
        const delay = computeBackoff(nextAttempt, deps.rng);
        await deps.markError(op.id, message, nextAttempt, delay);
        deps.emit({ type: 'upload_error', id: op.id, attempts: nextAttempt });
      }
    }
  }
  return settled;
}
