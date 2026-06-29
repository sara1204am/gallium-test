import { describe, expect, it } from 'vitest';
import { transition, isActive, initialState, type UploadState } from './state-machine';
import type { PresignResponse } from '@ga10/shared';

const file = { name: 'f.pdf' } as unknown as File;
const presigned = { url: 'https://x', fields: {} } as unknown as PresignResponse;
const pick = { type: 'PICK', file, entityType: 'dms', entityId: 'e1' } as const;

const presigning = (): UploadState => transition(initialState, pick);
const uploading = (): UploadState => transition(presigning(), { type: 'PRESIGN_OK', presigned, opfsPath: '/p' });
const stagingOffline = (): UploadState =>
  transition(presigning(), { type: 'OFFLINE_DETECTED', uploadOpId: 'op1' });

describe('PRESIGN_FAIL guard (L100)', () => {
  // True side: from presigning -> exact error state.
  it('from presigning produces an error state with the given message', () => {
    expect(transition(presigning(), { type: 'PRESIGN_FAIL', error: 'boom', retryable: false })).toEqual({
      kind: 'error',
      error: 'boom',
      retryable: false,
    });
  });

  // False side: from a non-presigning state the guard returns the state UNCHANGED
  // (same reference). If the guard is forced false, this would become an error
  // state instead — different kind AND different reference.
  it('from uploading is ignored (returns same state reference, not an error)', () => {
    const up = uploading();
    const out = transition(up, { type: 'PRESIGN_FAIL', error: 'boom', retryable: false });
    expect(out).toBe(up);
    expect(out.kind).toBe('uploading');
  });

  it('true and false sides differ', () => {
    const fromPresigning = transition(presigning(), { type: 'PRESIGN_FAIL', error: 'boom' });
    const fromUploading = transition(uploading(), { type: 'PRESIGN_FAIL', error: 'boom' });
    expect(fromPresigning.kind).toBe('error');
    expect(fromUploading.kind).toBe('uploading');
    expect(fromPresigning.kind).not.toBe(fromUploading.kind);
  });
});

describe('STAGED guard (L117)', () => {
  // True side: from staging-offline -> exact done state.
  it('from staging-offline produces a done state carrying the entity', () => {
    const out = transition(stagingOffline(), { type: 'STAGED' });
    expect(out.kind).toBe('done');
    if (out.kind === 'done') {
      expect(out.entityType).toBe('dms');
      expect(out.entityId).toBe('e1');
    }
  });

  // False side: from any other state STAGED is ignored (same reference).
  it('from presigning is ignored (returns same state reference, not done)', () => {
    const ps = presigning();
    const out = transition(ps, { type: 'STAGED' });
    expect(out).toBe(ps);
    expect(out.kind).toBe('presigning');
  });

  it('true and false sides differ', () => {
    const fromStaging = transition(stagingOffline(), { type: 'STAGED' });
    const fromPresigning = transition(presigning(), { type: 'STAGED' });
    expect(fromStaging.kind).toBe('done');
    expect(fromPresigning.kind).toBe('presigning');
    expect(fromStaging.kind).not.toBe(fromPresigning.kind);
  });
});

describe('default branch (L131)', () => {
  it('an unknown event type leaves the state unchanged (same reference)', () => {
    const ps = presigning();
    // Out-of-band event not in the UploadEvent union; the switch must hit default.
    const out = transition(ps, { type: 'TOTALLY_UNKNOWN' } as unknown as Parameters<typeof transition>[1]);
    expect(out).toBe(ps);
    expect(out.kind).toBe('presigning');
  });

  it('an unknown event from idle returns idle unchanged', () => {
    const out = transition(initialState, { type: 'NOPE' } as unknown as Parameters<typeof transition>[1]);
    expect(out).toBe(initialState);
  });
});

describe('isActive uploading / staging-offline (L140, L141 + StringLiteral)', () => {
  // Kills StringLiteral -> "" on 'uploading' (L140): with "" the === is false.
  it('is true for uploading', () => {
    expect(isActive(uploading())).toBe(true);
  });

  // Kills StringLiteral -> "" on 'staging-offline' (L141).
  it('is true for staging-offline', () => {
    expect(isActive(stagingOffline())).toBe(true);
  });

  // Anchor the exact kinds so the asserted truthiness is tied to the real states.
  it('exercises the precise kinds being matched', () => {
    expect(uploading().kind).toBe('uploading');
    expect(stagingOffline().kind).toBe('staging-offline');
  });
});
