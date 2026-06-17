import { describe, it, expect, beforeEach, vi } from 'vitest';

async function loadEnv() {
  const mod = await import('../env');
  return mod.env;
}

describe('env.ts production invariants — TRUST_PROXY (CRIT-3)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it('throws when NODE_ENV=production and TRUST_PROXY=false', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TRUST_PROXY', 'false');
    vi.stubEnv('SMTP_HOST', 'smtp.example.com');
    vi.stubEnv('COOKIE_SECURE', 'true');

    await expect(loadEnv()).rejects.toThrow(/TRUST_PROXY must be "true" in production/);
  });

  it('does not throw when NODE_ENV=production and TRUST_PROXY=true', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TRUST_PROXY', 'true');
    vi.stubEnv('SMTP_HOST', 'smtp.example.com');
    vi.stubEnv('COOKIE_SECURE', 'true');

    const env = await loadEnv();
    expect(env.TRUST_PROXY).toBe(true);
  });

  it('does not throw when NODE_ENV=development and TRUST_PROXY=false', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('TRUST_PROXY', 'false');

    const env = await loadEnv();
    expect(env.TRUST_PROXY).toBe(false);
  });
});

describe('env.ts JWT secret split (IMP-3)', () => {
  // The setup file (vitest.setup.ts) pre-populates JWT_SECRET to 64 zeros so
  // most tests have a working secret without extra stubs. The IMP-3 tests
  // explicitly override (or clear) JWT_SECRET so the new split is exercised
  // end-to-end.
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    // Required by env.ts schema
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5433/test');
    vi.stubEnv('REDIS_URL', 'redis://localhost:6380');
  });

  it('throws at jwt.ts import time when no JWT secrets are set', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    // Override the setup default so JWT_SECRET is empty → undefined
    vi.stubEnv('JWT_SECRET', '');

    const env = await loadEnv();
    expect(env.JWT_SECRET).toBeUndefined();
    expect(env.JWT_SECRET_STAFF).toBeUndefined();
    expect(env.JWT_SECRET_PORTAL).toBeUndefined();

    await expect(import('../auth/jwt')).rejects.toThrow(
      /JWT_SECRET_STAFF or legacy JWT_SECRET required/,
    );
  });

  it('parses env and loads jwt.ts when JWT_SECRET_STAFF + JWT_SECRET_PORTAL are set', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('JWT_SECRET_STAFF', '0'.repeat(64));
    vi.stubEnv('JWT_SECRET_PORTAL', '0'.repeat(64));
    vi.stubEnv('JWT_SECRET', '');

    const env = await loadEnv();
    expect(env.JWT_SECRET_STAFF).toBe('0'.repeat(64));
    expect(env.JWT_SECRET_PORTAL).toBe('0'.repeat(64));
    expect(env.JWT_SECRET).toBeUndefined();

    // jwt.ts must load without throwing when the dedicated secrets are set
    await expect(import('../auth/jwt')).resolves.toBeDefined();
  });

  it('parses env and loads jwt.ts when only legacy JWT_SECRET is set (dev fallback)', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('JWT_SECRET', '0'.repeat(64));
    // Clear the new ones (already undefined by default; explicit for clarity)
    vi.stubEnv('JWT_SECRET_STAFF', '');
    vi.stubEnv('JWT_SECRET_PORTAL', '');

    const env = await loadEnv();
    expect(env.JWT_SECRET).toBe('0'.repeat(64));
    expect(env.JWT_SECRET_STAFF).toBeUndefined();
    expect(env.JWT_SECRET_PORTAL).toBeUndefined();

    // Legacy fallback is accepted in dev — jwt.ts must still load
    await expect(import('../auth/jwt')).resolves.toBeDefined();
  });

  it('schema throws when JWT_SECRET_STAFF is set with < 32 chars', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('JWT_SECRET_STAFF', 'short');
    vi.stubEnv('JWT_SECRET_PORTAL', '0'.repeat(64));

    await expect(loadEnv()).rejects.toThrow();
  });

  it('schema throws when JWT_SECRET_PORTAL is set with < 32 chars', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('JWT_SECRET_STAFF', '0'.repeat(64));
    vi.stubEnv('JWT_SECRET_PORTAL', 'short');

    await expect(loadEnv()).rejects.toThrow();
  });

  it('throws at portal-jwt.ts import time when no portal secret is set', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('JWT_SECRET', '');
    // The dedicated portal secret is unset; legacy is also empty.

    // portal-jwt.ts requires either JWT_SECRET_PORTAL or legacy JWT_SECRET
    await expect(import('../auth/portal-jwt')).rejects.toThrow(
      /JWT_SECRET_PORTAL or legacy JWT_SECRET required/,
    );
  });
});
