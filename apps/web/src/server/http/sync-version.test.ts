/**
 * ROLLOUT-001 / ROLLOUT-004 — X-Sync-Version enforcement + kill switch.
 *
 * Unit tests for `assertSyncV2`, the F9 rollout gate. The function reads
 * `env.SYNC_VERSION_CUTOFF` on every call (no module-level caching) so the
 * kill switch and an emergency cutoff change take effect on the next request
 * after a `pm2 reload`. We mock `@/server/env` with a mutable object so each
 * test controls the cutoff independently.
 *
 * Acceptance criteria covered:
 *  - cutoff in the past + v1 client      → 503 { error.code: 'sync_v1_deprecated' }, Retry-After: 60
 *  - cutoff in the past + v2 client      → null (proceed → normal 200 flow)
 *  - SYNC_VERSION_CUTOFF=never (default) → null (kill switch on; v1 accepted)
 *  - cutoff in the future                → null (still accepting v1)
 *  - unparseable cutoff                  → null (safe default: never lock out v1)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Mutable env mock — tests reassign `mockEnv.SYNC_VERSION_CUTOFF` between cases.
// `vi.hoisted` lets the object exist before the hoisted `vi.mock` factory runs.
// `sync-version.ts` reads only `SYNC_VERSION_CUTOFF`, so a partial env suffices.
const mockEnv = vi.hoisted(() => ({ SYNC_VERSION_CUTOFF: 'never' as string }));
vi.mock('@/server/env', () => ({ env: mockEnv }));

// Import the standalone gate module (imports only `env`) so the test does not
// pull in the auth/logger/prisma chain of `with-auth.ts`.
import { assertSyncV2 } from './sync-version';

function makeReq(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('https://app.local/api/sync/push', {
    method: 'POST',
    headers,
  });
}

describe('assertSyncV2 (ROLLOUT-001 / ROLLOUT-004)', () => {
  beforeEach(() => {
    mockEnv.SYNC_VERSION_CUTOFF = 'never';
    vi.useRealTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('kill switch (ROLLOUT-004)', () => {
    it('returns null when SYNC_VERSION_CUTOFF=never (default), even for a v1 client', () => {
      mockEnv.SYNC_VERSION_CUTOFF = 'never';
      expect(assertSyncV2(makeReq())).toBeNull();
    });

    it('treats "NEVER" / whitespace case-insensitively as the kill switch', () => {
      mockEnv.SYNC_VERSION_CUTOFF = '  NEVER  ';
      expect(assertSyncV2(makeReq())).toBeNull();
    });

    it('treats an empty string as the kill switch (never enforce)', () => {
      mockEnv.SYNC_VERSION_CUTOFF = '';
      expect(assertSyncV2(makeReq())).toBeNull();
    });

    it('treats an unparseable cutoff as the kill switch (safe default)', () => {
      mockEnv.SYNC_VERSION_CUTOFF = 'not-a-date';
      expect(assertSyncV2(makeReq())).toBeNull();
    });
  });

  describe('cutoff in the past — enforcement ON (ROLLOUT-001)', () => {
    beforeEach(() => {
      mockEnv.SYNC_VERSION_CUTOFF = '1970-01-01T00:00:00.000Z';
    });

    it('blocks a v1 client (no header) with 503 + sync_v1_deprecated + Retry-After', async () => {
      const res = assertSyncV2(makeReq());
      expect(res).not.toBeNull();
      expect(res?.status).toBe(503);
      expect(res?.headers.get('Retry-After')).toBe('60');
      const body = (await res?.json()) as { error: { code: string } };
      expect(body.error.code).toBe('sync_v1_deprecated');
    });

    it('blocks a client that explicitly declares X-Sync-Version: 1', () => {
      const res = assertSyncV2(makeReq({ 'x-sync-version': '1' }));
      expect(res?.status).toBe(503);
    });

    it('allows a v2 client (X-Sync-Version: 2) → null (normal flow)', () => {
      expect(assertSyncV2(makeReq({ 'x-sync-version': '2' }))).toBeNull();
    });
  });

  describe('cutoff in the future — still accepting v1', () => {
    it('returns null for a v1 client before the cutoff instant', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      mockEnv.SYNC_VERSION_CUTOFF = '2099-01-01T00:00:00.000Z';
      expect(assertSyncV2(makeReq())).toBeNull();
    });
  });

  describe('runtime re-read (no module-level cache)', () => {
    it('flips from accept → block when the env changes between calls', () => {
      mockEnv.SYNC_VERSION_CUTOFF = 'never';
      expect(assertSyncV2(makeReq())).toBeNull();
      mockEnv.SYNC_VERSION_CUTOFF = '1970-01-01T00:00:00.000Z';
      expect(assertSyncV2(makeReq())?.status).toBe(503);
      mockEnv.SYNC_VERSION_CUTOFF = 'never';
      expect(assertSyncV2(makeReq())).toBeNull();
    });
  });
});
