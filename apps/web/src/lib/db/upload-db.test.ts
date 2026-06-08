// upload-db helpers (UPL-001).
//
// Uses `fake-indexeddb` to give Dexie a real IndexedDB in Node. Each spec gets
// a fresh database via `vi.resetModules()` + `deleteDatabase` (same pattern as
// offline-db.test.ts).

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EnqueueUploadOpInput } from './upload-db';

async function loadHelpers(): Promise<typeof import('./upload-db')> {
  vi.resetModules();
  return import('./upload-db');
}

function makeInput(id: string, overrides: Partial<EnqueueUploadOpInput> = {}): EnqueueUploadOpInput {
  return {
    id,
    entityType: 'library',
    entityId: `ent-${id}`,
    opfsPath: `uploads/${id}.bin`,
    fileName: `${id}.pdf`,
    fileMime: 'application/pdf',
    fileSize: 1234,
    ...overrides,
  };
}

beforeEach(() => {
  const req = indexedDB.deleteDatabase('ga10-offline');
  return new Promise<void>((resolve, reject) => {
    req.onsuccess = (): void => resolve();
    req.onerror = (): void => reject(req.error);
    req.onblocked = (): void => resolve();
  });
});

describe('enqueueUploadOp', () => {
  it('persists with status=pending, attempts=0, nextAttemptAt=0', async () => {
    const { enqueueUploadOp } = await loadHelpers();
    const rec = await enqueueUploadOp(makeInput('a'));
    expect(rec.status).toBe('pending');
    expect(rec.attempts).toBe(0);
    expect(rec.nextAttemptAt).toBe(0);
    expect(rec.attemptHistory).toEqual([]);
    expect(rec.createdAt).toBeGreaterThan(0);
  });

  it('round-trips through Dexie', async () => {
    const { enqueueUploadOp, listAllUploads } = await loadHelpers();
    await enqueueUploadOp(makeInput('a'));
    const all = await listAllUploads();
    expect(all).toHaveLength(1);
    expect(all[0]?.id).toBe('a');
  });
});

describe('listPendingUploads', () => {
  it('returns only ops whose backoff window has elapsed, oldest first', async () => {
    const { enqueueUploadOp, markUploadError, listPendingUploads } = await loadHelpers();
    await enqueueUploadOp(makeInput('old'));
    await new Promise((r) => setTimeout(r, 2));
    await enqueueUploadOp(makeInput('new'));
    // Push 'new' into the future via a long backoff.
    await markUploadError('new', 'boom', 1, 60_000);

    const pending = await listPendingUploads();
    expect(pending.map((p) => p.id)).toEqual(['old']);
  });
});

describe('markUploadError', () => {
  it('bumps attempts, appends history, schedules next attempt', async () => {
    const { enqueueUploadOp, markUploadError, listAllUploads } = await loadHelpers();
    await enqueueUploadOp(makeInput('a'));
    const before = Date.now();
    await markUploadError('a', 'net', 1, 5_000);
    const [rec] = await listAllUploads();
    expect(rec?.status).toBe('error');
    expect(rec?.attempts).toBe(1);
    expect(rec?.attemptHistory).toHaveLength(1);
    expect(rec?.attemptHistory[0]?.error).toBe('net');
    expect(rec?.nextAttemptAt).toBeGreaterThanOrEqual(before + 5_000);
  });
});

describe('markUploadDone', () => {
  it('sets status=done and stamps uploadedAt', async () => {
    const { enqueueUploadOp, markUploadDone, listAllUploads } = await loadHelpers();
    await enqueueUploadOp(makeInput('a'));
    await markUploadDone('a', { uploadedAt: 999 });
    const [rec] = await listAllUploads();
    expect(rec?.status).toBe('done');
    expect(rec?.uploadedAt).toBe(999);
  });
});

describe('markUploadDead', () => {
  it('relocates the op to uploadOpDead and emits no live op', async () => {
    const { enqueueUploadOp, markUploadDead, listAllUploads } = await loadHelpers();
    const { getOfflineDb } = await import('./offline-db');
    await enqueueUploadOp(makeInput('a'));
    await markUploadDead('a', 'fatal');
    expect(await listAllUploads()).toHaveLength(0);
    const dead = await getOfflineDb().uploadOpDead.toArray();
    expect(dead).toHaveLength(1);
    expect(dead[0]?.status).toBe('dead');
    expect(dead[0]?.attemptHistory.at(-1)?.error).toBe('fatal');
  });
});

describe('pruneUploadOpfsBlobs', () => {
  it('returns the set of paths still referenced by non-done ops', async () => {
    const { enqueueUploadOp, markUploadDone, pruneUploadOpfsBlobs } = await loadHelpers();
    await enqueueUploadOp(makeInput('keep', { opfsPath: 'uploads/keep.bin' }));
    await enqueueUploadOp(makeInput('drop', { opfsPath: 'uploads/drop.bin' }));
    await markUploadDone('drop');
    const referenced = await pruneUploadOpfsBlobs();
    expect(referenced.has('uploads/keep.bin')).toBe(true);
    expect(referenced.has('uploads/drop.bin')).toBe(false);
  });
});
