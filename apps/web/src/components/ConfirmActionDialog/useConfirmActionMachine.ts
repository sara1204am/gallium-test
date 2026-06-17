'use client';

// Internal state machine for ConfirmActionDialog (ADD-01). A pure reducer so
// transitions are testable in isolation. The component layers anti-double-submit
// (runId + inFlight refs) and the reauth/type-name gates on top.
//
//   idle → confirming → [authenticating] → submitting → success | error
//   error → submitting (retry)        any → idle (reset on close/reopen)
import { useReducer } from 'react';
import type { ConfirmMachineState } from './types';

export interface MachineState {
  status: ConfirmMachineState;
  /** Stable reference id shown to the user on error (for support). */
  errorRef: string | null;
  /** Machine-level error code (raw `action()` failures surface a generic one). */
  errorCode: string | null;
}

export type MachineAction =
  | { type: 'OPEN' }
  | { type: 'AUTH_START' }
  | { type: 'AUTH_DONE' }
  | { type: 'RUN' }
  | { type: 'SUCCESS' }
  | { type: 'ERROR'; ref: string; code: string }
  | { type: 'RESET' };

export const initialMachineState: MachineState = {
  status: 'idle',
  errorRef: null,
  errorCode: null,
};

export function machineReducer(state: MachineState, action: MachineAction): MachineState {
  switch (action.type) {
    case 'OPEN':
      return { status: 'confirming', errorRef: null, errorCode: null };
    case 'AUTH_START':
      // Guard: only from a non-terminal interactive state.
      if (state.status !== 'confirming' && state.status !== 'error') return state;
      return { ...state, status: 'authenticating' };
    case 'AUTH_DONE':
      if (state.status !== 'authenticating') return state;
      return { ...state, status: 'confirming' };
    case 'RUN':
      // Ignore if already submitting (anti double-submit, logic layer).
      if (state.status === 'submitting') return state;
      return { status: 'submitting', errorRef: null, errorCode: null };
    case 'SUCCESS':
      if (state.status !== 'submitting') return state;
      return { ...state, status: 'success' };
    case 'ERROR':
      if (state.status !== 'submitting') return state;
      return { status: 'error', errorRef: action.ref, errorCode: action.code };
    case 'RESET':
      return initialMachineState;
    default:
      return state;
  }
}

export function useConfirmActionMachine() {
  return useReducer(machineReducer, initialMachineState);
}
