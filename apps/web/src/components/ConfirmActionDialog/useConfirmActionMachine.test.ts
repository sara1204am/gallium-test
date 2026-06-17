import { describe, expect, it } from 'vitest';
import { initialMachineState, machineReducer } from './useConfirmActionMachine';

describe('machineReducer', () => {
  it('starts idle', () => {
    expect(initialMachineState.status).toBe('idle');
  });

  it('OPEN → confirming and clears errors', () => {
    const s = machineReducer(
      { status: 'error', errorRef: 'X', errorCode: 'boom' },
      { type: 'OPEN' },
    );
    expect(s).toEqual({ status: 'confirming', errorRef: null, errorCode: null });
  });

  it('confirming → authenticating → confirming', () => {
    const a = machineReducer({ status: 'confirming', errorRef: null, errorCode: null }, { type: 'AUTH_START' });
    expect(a.status).toBe('authenticating');
    const b = machineReducer(a, { type: 'AUTH_DONE' });
    expect(b.status).toBe('confirming');
  });

  it('RUN → submitting', () => {
    const s = machineReducer({ status: 'confirming', errorRef: null, errorCode: null }, { type: 'RUN' });
    expect(s.status).toBe('submitting');
  });

  it('RUN is a no-op while already submitting (anti double-submit)', () => {
    const submitting = { status: 'submitting' as const, errorRef: null, errorCode: null };
    expect(machineReducer(submitting, { type: 'RUN' })).toBe(submitting);
  });

  it('submitting → success', () => {
    const s = machineReducer({ status: 'submitting', errorRef: null, errorCode: null }, { type: 'SUCCESS' });
    expect(s.status).toBe('success');
  });

  it('submitting → error records ref + code', () => {
    const s = machineReducer(
      { status: 'submitting', errorRef: null, errorCode: null },
      { type: 'ERROR', ref: 'ABCD1234', code: 'action_failed' },
    );
    expect(s).toEqual({ status: 'error', errorRef: 'ABCD1234', errorCode: 'action_failed' });
  });

  it('error → submitting via RUN (retry)', () => {
    const err = { status: 'error' as const, errorRef: 'X', errorCode: 'action_failed' };
    const s = machineReducer(err, { type: 'RUN' });
    expect(s.status).toBe('submitting');
    expect(s.errorRef).toBeNull();
  });

  it('SUCCESS/ERROR are ignored unless submitting (stale-guard)', () => {
    const confirming = { status: 'confirming' as const, errorRef: null, errorCode: null };
    expect(machineReducer(confirming, { type: 'SUCCESS' })).toBe(confirming);
    expect(machineReducer(confirming, { type: 'ERROR', ref: 'r', code: 'c' })).toBe(confirming);
  });

  it('RESET returns to the initial state', () => {
    const s = machineReducer({ status: 'success', errorRef: 'X', errorCode: 'c' }, { type: 'RESET' });
    expect(s).toEqual(initialMachineState);
  });
});
