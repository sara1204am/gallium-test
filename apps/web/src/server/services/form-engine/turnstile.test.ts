import { afterEach, describe, expect, it, vi } from 'vitest';

// Mock the env module so we can drive TURNSTILE_SECRET_KEY presence.
vi.mock('../../env', () => ({ env: { TURNSTILE_SECRET_KEY: undefined } }));

import { verifyTurnstile } from './turnstile';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('verifyTurnstile — fail-closed in production (R12e)', () => {
  it('skips (open) when no secret in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const r = await verifyTurnstile('tok');
    expect(r.ok).toBe(true);
    expect(r.skipped).toBe(true);
  });

  it('FAILS CLOSED when no secret in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const r = await verifyTurnstile('tok');
    expect(r.ok).toBe(false);
    expect(r.skipped).toBe(false);
    expect(r.errorCodes).toContain('turnstile-misconfigured');
  });
});
