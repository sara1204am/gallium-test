'use client';

// upload-db.ts (UPL-001) — Dexie helpers for the F5 file-upload queue.
//
// The `uploadOp` and `uploadOpDead` tables are declared in the v7 schema
// (`offline-db.ts`, SYN-001). This module is the *only* place that mutates them,
// keeping the upload state machine (`lib/upload/state-machine.ts`) and the
// upload worker (`workers/upload.worker.ts`) free of raw Dexie access — same
// convention as the sync op-log helpers in `offline-db.ts`.
//
// An op moves: pending → in_flight → done (and the OPFS blob is pruned), or
// pending → error (with backoff) → … → dead (relocated to `uploadOpDead`).

import type { SyncEntityTypeV2 } from '@ga10/shared';
import type { UploadOpRecordV2 } from './offline-db';
import { getOfflineDb } from './offline-db';

// Re-export the record type so the upload state machine, worker, and queue can
// import it from the helper module they already depend on.
export type { UploadOpRecordV2 } from './offline-db';

/** Input to {@link enqueueUploadOp} — everything except the queue bookkeeping. */
export interface EnqueueUploadOpInput {
  id: string;
  entityType: SyncEntityTypeV2;
  entityId: string;
  opfsPath: string;
  fileName: string;
  fileMime: string;
  fileSize: number;
}

/**
 * Persist a new upload op in `pending` state. Bookkeeping fields are seeded to
 * their initial values (`attempts=0`, `nextAttemptAt=0`, empty history) so the
 * worker's `[status+nextAttemptAt]` query picks it up on the next tick.
 */
export async function enqueueUploadOp(input: EnqueueUploadOpInput): Promise<UploadOpRecordV2> {
  const record: UploadOpRecordV2 = {
    id: input.id,
    entityType: input.entityType,
    entityId: input.entityId,
    opfsPath: input.opfsPath,
    fileName: input.fileName,
    fileMime: input.fileMime,
    fileSize: input.fileSize,
    status: 'pending',
    attempts: 0,
    attemptHistory: [],
    nextAttemptAt: 0,
    createdAt: Date.now(),
  };
  await getOfflineDb().uploadOp.put(record);
  return record;
}

/**
 * Pending/errored ops whose backoff window has elapsed, oldest first. The
 * worker iterates this list each tick; `nextAttemptAt <= now` is enforced here
 * so callers never re-implement the backoff gate.
 */
export async function listPendingUploads(now = Date.now()): Promise<UploadOpRecordV2[]> {
  const db = getOfflineDb();
  const rows = await db.uploadOp
    .where('status')
    .anyOf(['pending', 'error'])
    .toArray();
  return rows
    .filter((r) => r.nextAttemptAt <= now)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** All ops still queued (any non-terminal status), regardless of backoff. */
export async function listAllUploads(): Promise<UploadOpRecordV2[]> {
  return getOfflineDb().uploadOp.toArray();
}

/** Mark an op as actively uploading (so a second worker tick skips it). */
export async function markUploadInFlight(id: string): Promise<void> {
  await getOfflineDb().uploadOp.update(id, { status: 'in_flight' });
}

/** Mark an op done and stamp the completion time. The blob is pruned separately. */
export async function markUploadDone(id: string, opts: { uploadedAt?: number } = {}): Promise<void> {
  await getOfflineDb().uploadOp.update(id, {
    status: 'done',
    uploadedAt: opts.uploadedAt ?? Date.now(),
  });
}

/**
 * Record a transient failure: bump `attempts`, append to `attemptHistory`, and
 * schedule the next retry. Status goes back to `error` so the next tick retries
 * once the backoff window elapses.
 */
export async function markUploadError(
  id: string,
  errorMessage: string,
  attempts: number,
  delayMs: number,
): Promise<void> {
  const db = getOfflineDb();
  const existing = await db.uploadOp.get(id);
  const history = existing?.attemptHistory ?? [];
  await db.uploadOp.update(id, {
    status: 'error',
    attempts,
    attemptHistory: [...history, { at: Date.now(), error: errorMessage }],
    nextAttemptAt: Date.now() + delayMs,
  });
}

/**
 * Move an op to the dead-letter table after the retry budget is exhausted. The
 * row is removed from the live queue and stamped with `detectedAt` so the
 * health panel can age it out.
 */
export async function markUploadDead(id: string, errorMessage: string): Promise<void> {
  const db = getOfflineDb();
  await db.transaction('rw', db.uploadOp, db.uploadOpDead, async () => {
    const existing = await db.uploadOp.get(id);
    if (!existing) return;
    const history = [...(existing.attemptHistory ?? []), { at: Date.now(), error: errorMessage }];
    await db.uploadOpDead.put({ ...existing, status: 'dead', attemptHistory: history });
    await db.uploadOp.delete(id);
  });
}

/** Remove a settled op from the live queue (after its blob has been pruned). */
export async function removeUploadOp(id: string): Promise<void> {
  await getOfflineDb().uploadOp.delete(id);
}

/**
 * Garbage-collect OPFS blob paths whose ops are gone (done + removed, or never
 * persisted). Returns the set of `opfsPath`s still referenced by a live op so
 * the caller (the OPFS worker / quota sweep) can delete everything else.
 */
export async function pruneUploadOpfsBlobs(): Promise<Set<string>> {
  const rows = await getOfflineDb().uploadOp.toArray();
  return new Set(rows.filter((r) => r.status !== 'done').map((r) => r.opfsPath));
}
