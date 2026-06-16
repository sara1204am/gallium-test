import { describe, expect, it, vi } from 'vitest';
import type IORedis from 'ioredis';
import { revokeJti } from '../revocation';

function makeRedis(impl: IORedis['set']): IORedis {
  return { set: vi.fn(impl) } as unknown as IORedis;
}

describe('revokeJti', () => {
  const future = Math.floor(Date.now() / 1000) + 3600;

  it('resolves without error when Redis returns "OK"', async () => {
    const redis = makeRedis(async () => 'OK');
    await expect(revokeJti(redis, 'jti-1', future)).resolves.toBeUndefined();
    expect(redis.set).toHaveBeenCalledWith('revoked:jti:jti-1', '1', 'EX', expect.any(Number));
  });

  it('throws when Redis returns null (SET NX prevented the write)', async () => {
    const redis = makeRedis((async () => null) as unknown as IORedis['set']);
    await expect(revokeJti(redis, 'jti-2', future)).rejects.toThrow(
      /Failed to revoke JTI jti-2/,
    );
  });

  it('throws when Redis returns a non-OK status', async () => {
    const redis = makeRedis(async () => 'QUEUED' as unknown as 'OK');
    await expect(revokeJti(redis, 'jti-3', future)).rejects.toThrow(
      /redis returned QUEUED/,
    );
  });

  it('propagates a connection error from Redis', async () => {
    const connErr = new Error('ECONNREFUSED');
    const redis = makeRedis(async () => {
      throw connErr;
    });
    await expect(revokeJti(redis, 'jti-4', future)).rejects.toBe(connErr);
  });

  it('still writes a 1-second entry when the token is already expired (idempotent)', async () => {
    const redis = makeRedis(async () => 'OK');
    const past = Math.floor(Date.now() / 1000) - 60;
    await expect(revokeJti(redis, 'jti-5', past)).resolves.toBeUndefined();
    expect(redis.set).toHaveBeenCalledWith('revoked:jti:jti-5', '1', 'EX', 1);
  });
});
