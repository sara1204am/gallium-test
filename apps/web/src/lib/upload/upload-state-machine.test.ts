// Upload state machine (UPL-007) — pure reducer tests.

import { describe, expect, it } from 'vitest';
import type { PresignResponse } from '@ga10/shared';
import { type UploadState, initialState, isActive, transition } from './state-machine';

const file = new File([new Uint8Array([1, 2, 3])], 'a.pdf', { type: 'application/pdf' });

const presigned: PresignResponse = {
  key: 'library/lib-1/x-a.pdf',
  url: 'https://minio.local/put',
  method: 'PUT',
  headers: { 'content-type': 'application/pdf' },
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  multipart: false,
};

function pick(state: UploadState = initialState): UploadState {
  return transition(state, { type: 'PICK', file, entityType: 'library', entityId: 'lib-1' });
}

describe('online happy path', () => {
  it('PICK → presigning → uploading (with progress) → done', () => {
    let s = pick();
    expect(s.kind).toBe('presigning');

    s = transition(s, { type: 'PRESIGN_OK', presigned, opfsPath: 'uploads/a.bin' });
    expect(s.kind).toBe('uploading');
    if (s.kind === 'uploading') {
      expect(s.presigned.url).toBe('https://minio.local/put');
      expect(s.progress).toBe(0);
    }

    s = transition(s, { type: 'PROGRESS', percent: 42 });
    expect(s.kind === 'uploading' && s.progress).toBe(42);

    s = transition(s, { type: 'COMPLETE' });
    expect(s.kind).toBe('done');
    if (s.kind === 'done') {
      expect(s.entityId).toBe('lib-1');
      expect(s.uploadedAt).toBeGreaterThan(0);
    }
  });

  it('clamps progress to 0..100', () => {
    let s = transition(pick(), { type: 'PRESIGN_OK', presigned, opfsPath: 'p' });
    s = transition(s, { type: 'PROGRESS', percent: 250 });
    expect(s.kind === 'uploading' && s.progress).toBe(100);
    s = transition(s, { type: 'PROGRESS', percent: -5 });
    expect(s.kind === 'uploading' && s.progress).toBe(0);
  });
});

describe('offline branch', () => {
  it('PICK → staging-offline → done', () => {
    let s = pick();
    s = transition(s, { type: 'OFFLINE_DETECTED', uploadOpId: 'op-1' });
    expect(s.kind).toBe('staging-offline');
    if (s.kind === 'staging-offline') {
      expect(s.uploadOpId).toBe('op-1');
      expect(s.file).toBe(file);
    }
    s = transition(s, { type: 'STAGED' });
    expect(s.kind).toBe('done');
  });

  it('OFFLINE_DETECTED while uploading also stages', () => {
    let s = transition(pick(), { type: 'PRESIGN_OK', presigned, opfsPath: 'p' });
    s = transition(s, { type: 'OFFLINE_DETECTED', uploadOpId: 'op-2' });
    expect(s.kind).toBe('staging-offline');
  });
});

describe('failures + guards', () => {
  it('PRESIGN_FAIL → error (retryable by default)', () => {
    const s = transition(pick(), { type: 'PRESIGN_FAIL', error: 'net' });
    expect(s).toEqual({ kind: 'error', error: 'net', retryable: true });
  });

  it('FAIL from any state → error', () => {
    const s = transition(pick(), { type: 'FAIL', error: 'boom', retryable: false });
    expect(s).toEqual({ kind: 'error', error: 'boom', retryable: false });
  });

  it('CANCEL resets to idle', () => {
    expect(transition(pick(), { type: 'CANCEL' })).toEqual(initialState);
  });

  it('ignores out-of-order events without throwing', () => {
    // PROGRESS while presigning is a no-op.
    const s = pick();
    expect(transition(s, { type: 'PROGRESS', percent: 50 })).toBe(s);
    // COMPLETE from idle is a no-op.
    expect(transition(initialState, { type: 'COMPLETE' })).toBe(initialState);
    // OFFLINE_DETECTED from idle is a no-op.
    expect(transition(initialState, { type: 'OFFLINE_DETECTED', uploadOpId: 'x' })).toBe(
      initialState,
    );
  });

  it('isActive reflects in-progress states', () => {
    expect(isActive(initialState)).toBe(false);
    expect(isActive(pick())).toBe(true);
    expect(isActive({ kind: 'done', entityType: 'library', entityId: 'x', uploadedAt: 1 })).toBe(
      false,
    );
  });
});
