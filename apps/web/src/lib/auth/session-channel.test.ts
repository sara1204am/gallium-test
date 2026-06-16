// @vitest-environment jsdom
/**
 * AUTH-008 — cross-tab session channel.
 *
 *  1. postSessionEnded(reason) reaches a separate tab's channel.
 *  2. postSessionStarted() reaches other tabs.
 *  3. postActivity() is throttled (a burst yields a single broadcast).
 *  4. The sender does NOT receive its own posts (BroadcastChannel semantics) —
 *     this is what keeps same-tab subscribers from echoing.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  postActivity,
  postSessionEnded,
  postSessionStarted,
  subscribeSessionChannel,
  type SessionChannelMessage,
} from './session-channel';

const CHANNEL = 'ga10-auth';
let other: BroadcastChannel;
let received: SessionChannelMessage[];

const settle = () => new Promise((r) => setTimeout(r, 15));

beforeEach(() => {
  received = [];
  other = new BroadcastChannel(CHANNEL);
  other.onmessage = (e) => received.push(e.data as SessionChannelMessage);
});

afterEach(() => {
  other.close();
});

describe('session-channel', () => {
  it('broadcasts session_ended with the reason to other tabs', async () => {
    postSessionEnded('idle');
    await settle();
    expect(received).toContainEqual({ type: 'session_ended', reason: 'idle' });
  });

  it('broadcasts session_started to other tabs', async () => {
    postSessionStarted();
    await settle();
    expect(received).toContainEqual({ type: 'session_started' });
  });

  it('throttles a burst of activity into a single broadcast', async () => {
    postActivity();
    postActivity();
    postActivity();
    await settle();
    const activity = received.filter((m) => m.type === 'activity');
    expect(activity).toHaveLength(1);
  });

  it('does not deliver a tab its own posts (no echo loop)', async () => {
    const mine: SessionChannelMessage[] = [];
    const unsubscribe = subscribeSessionChannel((m) => mine.push(m));
    postSessionEnded('session_expired');
    await settle();
    // The other (separate) channel saw it...
    expect(received).toContainEqual({ type: 'session_ended', reason: 'session_expired' });
    // ...but our own subscriber on the singleton channel did not.
    expect(mine).toHaveLength(0);
    unsubscribe();
  });
});
