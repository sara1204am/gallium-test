// Upload queue drain (UPL-004).

import { describe, expect, it, vi } from 'vitest';
import type { PresignResponse } from '@ga10/shared';
import type { UploadOpRecordV2 } from '@/lib/db/upload-db';
import { type UploadQueueDeps, type UploadQueueEvent, runTick } from './upload-queue';

function op(overrides: Partial<UploadOpRecordV2> = {}): UploadOpRecordV2 {
  return {
    id: 'op-1',
    entityType: 'library',
    entityId: 'lib-1',
    opfsPath: 'uploads/op-1.bin',
    fileName: 'a.pdf',
    fileMime: 'application/pdf',
    fileSize: 10,
    status: 'pending',
    attempts: 0,
    attemptHistory: [],
    nextAttemptAt: 0,
    createdAt: 1,
    ...overrides,
  };
}

const presigned: PresignResponse = {
  key: 'k',
  url: 'https://minio.local/put',
  method: 'PUT',
  headers: {},
  expiresAt: new Date().toISOString(),
  multipart: false,
};

function makeDeps(pending: UploadOpRecordV2[], overrides: Partial<UploadQueueDeps> = {}) {
  const events: UploadQueueEvent[] = [];
  const calls = {
    markInFlight: vi.fn(async (_id: string) => {}),
    markDone: vi.fn(async (_id: string, _opts: { uploadedAt: number }) => {}),
    markError: vi.fn(async (_id: string, _error: string, _attempts: number, _delayMs: number) => {}),
    markDead: vi.fn(async (_id: string, _error: string) => {}),
    presign: vi.fn(async () => presigned),
    readBlob: vi.fn(async () => new ArrayBuffer(10)),
    deleteBlob: vi.fn(async () => {}),
    putBlob: vi.fn(async () => {}),
  };
  const deps: UploadQueueDeps = {
    isOnline: () => true,
    now: () => 1000,
    listPending: async () => pending,
    markInFlight: calls.markInFlight,
    markDone: calls.markDone,
    markError: calls.markError,
    markDead: calls.markDead,
    presign: calls.presign,
    readBlob: calls.readBlob,
    deleteBlob: calls.deleteBlob,
    putBlob: calls.putBlob,
    emit: (e) => events.push(e),
    rng: () => 0.5,
    ...overrides,
  };
  return { deps, events, calls };
}

describe('runTick — happy path', () => {
  it('presigns, uploads, marks done, prunes the blob, emits upload_done', async () => {
    const { deps, events, calls } = makeDeps([op()]);
    const settled = await runTick(deps);
    expect(settled).toBe(1);
    expect(calls.markInFlight).toHaveBeenCalledWith('op-1');
    expect(calls.presign).toHaveBeenCalledOnce();
    expect(calls.putBlob).toHaveBeenCalledOnce();
    expect(calls.markDone).toHaveBeenCalledWith('op-1', { uploadedAt: 1000 });
    expect(calls.deleteBlob).toHaveBeenCalledWith('uploads/op-1.bin');
    expect(events).toContainEqual({ type: 'upload_done', id: 'op-1' });
  });
});

describe('runTick — offline', () => {
  it('skips entirely when offline', async () => {
    const { deps, calls } = makeDeps([op()], { isOnline: () => false });
    expect(await runTick(deps)).toBe(0);
    expect(calls.presign).not.toHaveBeenCalled();
  });
});

describe('runTick — transient failure', () => {
  it('bumps attempts with backoff and emits upload_error (not dead) below the budget', async () => {
    const { deps, events, calls } = makeDeps([op({ attempts: 1 })], {
      putBlob: vi.fn(async () => {
        throw new Error('network_error');
      }),
    });
    await runTick(deps);
    expect(calls.markError).toHaveBeenCalledOnce();
    const call = calls.markError.mock.calls[0];
    expect(call?.[0]).toBe('op-1');
    expect(call?.[1]).toBe('network_error');
    expect(call?.[2]).toBe(2);
    expect(call?.[3]).toBeGreaterThan(0);
    expect(calls.markDead).not.toHaveBeenCalled();
    expect(events).toContainEqual({ type: 'upload_error', id: 'op-1', attempts: 2 });
  });
});

describe('runTick — dead-letter after 5 attempts', () => {
  it('moves the op to dead and emits upload_dead on the 5th failure', async () => {
    // attempts=4 → nextAttempt=5 === MAX_UPLOAD_ATTEMPTS → dead.
    const { deps, events, calls } = makeDeps([op({ attempts: 4 })], {
      putBlob: vi.fn(async () => {
        throw new Error('fatal');
      }),
    });
    const settled = await runTick(deps);
    expect(settled).toBe(1);
    expect(calls.markDead).toHaveBeenCalledWith('op-1', 'fatal');
    expect(calls.markError).not.toHaveBeenCalled();
    expect(events).toContainEqual({ type: 'upload_dead', id: 'op-1' });
  });
});

describe('runTick — progress', () => {
  it('forwards putBlob progress as upload_progress events', async () => {
    const { deps, events } = makeDeps([op()], {
      putBlob: vi.fn(async (_p, _d, onProgress: (n: number) => void) => {
        onProgress(50);
      }),
    });
    await runTick(deps);
    expect(events).toContainEqual({ type: 'upload_progress', id: 'op-1', percent: 50 });
  });
});
