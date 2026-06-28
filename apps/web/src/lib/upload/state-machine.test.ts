import { describe, expect, it, vi, afterEach } from 'vitest';
import { transition, isActive, initialState, type UploadState } from './state-machine';
import type { PresignResponse } from '@ga10/shared';

const file = { name: 'f.pdf' } as unknown as File;
const presigned = { url: 'https://x', fields: {} } as unknown as PresignResponse;

const pick = { type: 'PICK', file, entityType: 'dms', entityId: 'e1' } as const;

function presigningState(): UploadState {
  return transition(initialState, pick);
}

afterEach(() => vi.useRealTimers());

describe('transition', () => {
  it('PICK from idle moves to presigning', () => {
    const s = transition(initialState, pick);
    expect(s.kind).toBe('presigning');
  });

  it('PICK replaces any in-progress flow', () => {
    const uploading = transition(presigningState(), { type: 'PRESIGN_OK', presigned, opfsPath: '/p' });
    const s = transition(uploading, pick);
    expect(s.kind).toBe('presigning');
  });

  it('PRESIGN_OK moves presigning -> uploading with progress 0', () => {
    const s = transition(presigningState(), { type: 'PRESIGN_OK', presigned, opfsPath: '/p' });
    expect(s.kind).toBe('uploading');
    if (s.kind === 'uploading') expect(s.progress).toBe(0);
  });

  it('PRESIGN_OK is ignored when not presigning', () => {
    expect(transition(initialState, { type: 'PRESIGN_OK', presigned, opfsPath: '/p' })).toBe(initialState);
  });

  it('PRESIGN_FAIL moves to error and defaults retryable to true', () => {
    const s = transition(presigningState(), { type: 'PRESIGN_FAIL', error: 'boom' });
    expect(s.kind).toBe('error');
    if (s.kind === 'error') expect(s.retryable).toBe(true);
  });

  it('PROGRESS clamps to 0..100', () => {
    const up = transition(presigningState(), { type: 'PRESIGN_OK', presigned, opfsPath: '/p' });
    const over = transition(up, { type: 'PROGRESS', percent: 150 });
    const under = transition(up, { type: 'PROGRESS', percent: -5 });
    if (over.kind === 'uploading') expect(over.progress).toBe(100);
    if (under.kind === 'uploading') expect(under.progress).toBe(0);
  });

  it('PROGRESS is ignored when not uploading', () => {
    expect(transition(presigningState(), { type: 'PROGRESS', percent: 50 }).kind).toBe('presigning');
  });

  it('COMPLETE moves uploading -> done', () => {
    const up = transition(presigningState(), { type: 'PRESIGN_OK', presigned, opfsPath: '/p' });
    const s = transition(up, { type: 'COMPLETE' });
    expect(s.kind).toBe('done');
  });

  it('OFFLINE_DETECTED from presigning/uploading stages offline', () => {
    const s = transition(presigningState(), { type: 'OFFLINE_DETECTED', uploadOpId: 'op1' });
    expect(s.kind).toBe('staging-offline');
    if (s.kind === 'staging-offline') expect(s.uploadOpId).toBe('op1');
  });

  it('OFFLINE_DETECTED is ignored from idle', () => {
    expect(transition(initialState, { type: 'OFFLINE_DETECTED', uploadOpId: 'op1' })).toBe(initialState);
  });

  it('STAGED moves staging-offline -> done', () => {
    const staged = transition(presigningState(), { type: 'OFFLINE_DETECTED', uploadOpId: 'op1' });
    const s = transition(staged, { type: 'STAGED' });
    expect(s.kind).toBe('done');
  });

  it('FAIL always moves to error', () => {
    const s = transition(presigningState(), { type: 'FAIL', error: 'x', retryable: false });
    expect(s).toEqual({ kind: 'error', error: 'x', retryable: false });
  });

  it('CANCEL resets to initial', () => {
    expect(transition(presigningState(), { type: 'CANCEL' })).toBe(initialState);
  });
});

describe('isActive', () => {
  it('is true for in-progress states and false for terminal ones', () => {
    expect(isActive(presigningState())).toBe(true);
    expect(isActive(initialState)).toBe(false);
    expect(isActive({ kind: 'done', entityType: 'dms', entityId: 'e', uploadedAt: 0 })).toBe(false);
    expect(isActive({ kind: 'error', error: 'x', retryable: true })).toBe(false);
  });
});
