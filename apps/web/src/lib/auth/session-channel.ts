'use client';

// Cross-tab session coordination (AUTH-008).
//
// A single `BroadcastChannel('ga10-auth')` keeps every open tab of the app in
// sync on two things:
//   1. User activity — `postActivity()` (throttled) lets one active tab reset
//      the idle timer of all the other tabs, so a user reading in tab A is not
//      logged out by the idle timer of an untouched tab B.
//   2. Session lifecycle — `postSessionEnded(reason)` propagates a logout
//      (idle / session_expired / force_logout) to every tab at once, and
//      `postSessionStarted()` clears a stale `session_expired` after a fresh
//      login elsewhere.
//
// Browser-only. On unsupported runtimes (SSR, old browsers without
// BroadcastChannel) every export is a safe no-op so callers never need to
// guard. We deliberately do NOT touch the connectivity store / window here —
// the subscribers decide what to do with each message (keeps this module a
// pure transport, mirroring `session-expired.ts`).

export type SessionEndReason = 'session_expired' | 'idle' | 'force_logout';

export type SessionChannelMessage =
  | { type: 'activity'; at: number }
  | { type: 'session_ended'; reason: SessionEndReason }
  | { type: 'session_started' };

const CHANNEL_NAME = 'ga10-auth';

/** Don't rebroadcast activity more than once every 5s (mirrors the idle hook's throttle intent). */
const ACTIVITY_THROTTLE_MS = 5_000;

let channel: BroadcastChannel | null = null;
let channelResolved = false;
let lastActivityPost = 0;

function getChannel(): BroadcastChannel | null {
  if (channelResolved) return channel;
  channelResolved = true;
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    channel = null;
  } else {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }
  return channel;
}

function post(msg: SessionChannelMessage): void {
  try {
    getChannel()?.postMessage(msg);
  } catch {
    // channel closed / serialization issue — best effort, never throw on a UI path.
  }
}

/** Broadcast local user activity so other tabs reset their idle timer (throttled). */
export function postActivity(): void {
  const now = Date.now();
  if (now - lastActivityPost < ACTIVITY_THROTTLE_MS) return;
  lastActivityPost = now;
  post({ type: 'activity', at: now });
}

/** Broadcast that the session ended (logout) so other tabs mirror the eviction. */
export function postSessionEnded(reason: SessionEndReason): void {
  post({ type: 'session_ended', reason });
}

/** Broadcast that a fresh session started so other tabs clear a stale expired state. */
export function postSessionStarted(): void {
  post({ type: 'session_started' });
}

/**
 * Subscribe to cross-tab session messages. Returns an unsubscribe function.
 * The handler never receives this tab's own posts (BroadcastChannel excludes
 * the sender), so there is no echo to guard against.
 */
export function subscribeSessionChannel(
  handler: (msg: SessionChannelMessage) => void,
): () => void {
  const ch = getChannel();
  if (!ch) return () => undefined;
  const listener = (e: MessageEvent) => {
    const data = e.data as SessionChannelMessage | undefined;
    if (data && typeof data === 'object' && 'type' in data) handler(data);
  };
  ch.addEventListener('message', listener);
  return () => ch.removeEventListener('message', listener);
}
