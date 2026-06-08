// Upload state machine (UPL-007).
//
// A pure, deterministic reducer for a SINGLE file's upload lifecycle. The React
// hook (`hooks/useLibraryUpload.ts`) and the offline worker drive it with
// events and perform the side effects (presign fetch, OPFS write, XHR PUT,
// Dexie enqueue) in response to the resulting state — keeping `transition`
// trivially unit-testable with no I/O.
//
// States:
//   idle           — nothing picked yet (initial)
//   presigning     — file picked while online; presign request in flight
//   uploading      — presign OK; XHR PUT in flight (carries 0–100 progress)
//   staging-offline— file picked while offline; written to OPFS + enqueued
//   done           — uploaded (online) or staged (offline) successfully
//   error          — terminal-but-maybe-retryable failure
//
// The XHR handle lives in the hook's refs, not in the state, so the state stays
// structurally-cloneable and pure. The spec's `xhr` field is intentionally
// omitted here.

import type { PresignResponse, SyncEntityTypeV2 } from '@ga10/shared';

export type UploadState =
  | { kind: 'idle' }
  | { kind: 'presigning'; file: File; entityType: SyncEntityTypeV2; entityId: string }
  | {
      kind: 'uploading';
      file: File;
      entityType: SyncEntityTypeV2;
      entityId: string;
      opfsPath: string;
      presigned: PresignResponse;
      progress: number;
    }
  | {
      kind: 'staging-offline';
      file: File;
      entityType: SyncEntityTypeV2;
      entityId: string;
      uploadOpId: string;
    }
  | { kind: 'done'; entityType: SyncEntityTypeV2; entityId: string; uploadedAt: number }
  | { kind: 'error'; error: string; retryable: boolean };

export type UploadEvent =
  | { type: 'PICK'; file: File; entityType: SyncEntityTypeV2; entityId: string }
  | { type: 'PRESIGN_OK'; presigned: PresignResponse; opfsPath: string }
  | { type: 'PRESIGN_FAIL'; error: string; retryable?: boolean }
  | { type: 'PROGRESS'; percent: number }
  | { type: 'COMPLETE' }
  | { type: 'FAIL'; error: string; retryable: boolean }
  | { type: 'OFFLINE_DETECTED'; uploadOpId: string }
  | { type: 'STAGED' }
  | { type: 'CANCEL' };

export const initialState: UploadState = { kind: 'idle' };

/**
 * Deterministic transition. Unknown (state, event) pairs return the current
 * state unchanged (no throw) so a late/duplicate event from an aborted XHR
 * cannot crash the driver.
 */
export function transition(state: UploadState, event: UploadEvent): UploadState {
  switch (event.type) {
    case 'PICK':
      // A pick is always accepted from any state (re-pick replaces the flow).
      return {
        kind: 'presigning',
        file: event.file,
        entityType: event.entityType,
        entityId: event.entityId,
      };

    case 'OFFLINE_DETECTED':
      // Offline branch: only meaningful while we were trying to go online.
      if (state.kind === 'presigning' || state.kind === 'uploading') {
        return {
          kind: 'staging-offline',
          file: state.file,
          entityType: state.entityType,
          entityId: state.entityId,
          uploadOpId: event.uploadOpId,
        };
      }
      return state;

    case 'PRESIGN_OK':
      if (state.kind !== 'presigning') return state;
      return {
        kind: 'uploading',
        file: state.file,
        entityType: state.entityType,
        entityId: state.entityId,
        opfsPath: event.opfsPath,
        presigned: event.presigned,
        progress: 0,
      };

    case 'PRESIGN_FAIL':
      if (state.kind !== 'presigning') return state;
      return { kind: 'error', error: event.error, retryable: event.retryable ?? true };

    case 'PROGRESS':
      if (state.kind !== 'uploading') return state;
      return { ...state, progress: Math.max(0, Math.min(100, event.percent)) };

    case 'COMPLETE':
      if (state.kind !== 'uploading') return state;
      return {
        kind: 'done',
        entityType: state.entityType,
        entityId: state.entityId,
        uploadedAt: Date.now(),
      };

    case 'STAGED':
      if (state.kind !== 'staging-offline') return state;
      return {
        kind: 'done',
        entityType: state.entityType,
        entityId: state.entityId,
        uploadedAt: Date.now(),
      };

    case 'FAIL':
      return { kind: 'error', error: event.error, retryable: event.retryable };

    case 'CANCEL':
      return initialState;

    default:
      return state;
  }
}

/** Whether the machine is in a non-terminal, in-progress state. */
export function isActive(state: UploadState): boolean {
  return (
    state.kind === 'presigning' ||
    state.kind === 'uploading' ||
    state.kind === 'staging-offline'
  );
}
