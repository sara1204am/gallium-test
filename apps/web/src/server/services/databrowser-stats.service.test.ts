// Whitelist enforcement on the stats service. The core invariant: if the
// caller passes a column that isn't in the hard-coded `ALL_COLUMNS` map,
// we throw BadRequestError BEFORE issuing any SQL — even if the model
// argument is valid. Same for an attempt to query a non-whitelisted model.
import { describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '../http/errors';
import { quality, anomaly } from './databrowser-stats.service';

const queryRawMock = vi.fn();
const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: { $queryRaw: queryRawMock } as never,
  prismaReplica: null as never,
  redis: {} as never,
  qc: {} as never,
  logger: { child: () => ({ error: () => {}, info: () => {}, warn: () => {} }) } as never,
  user: { id: 'u-1', email: 'a@x.com', roles: ['admin'], officeIds: ['*'] },
};

describe('quality whitelist', () => {
  it('rejects unknown columns BEFORE issuing SQL', async () => {
    queryRawMock.mockReset();
    await expect(
      // biome-ignore lint/suspicious/noExplicitAny: test passes a string outside the typed union to hit the runtime guard
      quality(ctx, 'beneficiary', ['DROP TABLE users; --']),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it('allows whitelisted columns', async () => {
    queryRawMock.mockReset().mockResolvedValue([{ total: 10n, non_null: 8n }]);
    const result = await quality(ctx, 'beneficiary', ['first_name']);
    expect(result).toHaveLength(1);
    expect(result[0]?.qualityPct).toBe(80);
  });
});

describe('anomaly whitelist', () => {
  it('rejects unknown columns BEFORE issuing SQL', async () => {
    queryRawMock.mockReset();
    await expect(
      anomaly(ctx, 'beneficiary', ['unknown_col']),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it('returns null stats for non-numeric whitelisted columns (no SQL needed)', async () => {
    queryRawMock.mockReset();
    const result = await anomaly(ctx, 'beneficiary', ['first_name']);
    expect(result[0]?.mean).toBeNull();
    expect(result[0]?.stddevSigma).toBeNull();
    expect(result[0]?.outliers).toBeNull();
    expect(queryRawMock).not.toHaveBeenCalled();
  });
});
