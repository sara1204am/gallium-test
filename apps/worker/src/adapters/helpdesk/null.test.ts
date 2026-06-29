import { describe, it, expect, vi, afterEach } from 'vitest';
import { NullAdapter } from './null';

afterEach(() => vi.restoreAllMocks());

describe('NullAdapter.submit', () => {
  it('returns a synthetic external id and logs without hitting the network', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const result = await new NullAdapter().submit({
      subject: 'Test',
      description: 'd',
      severity: 'low',
    });
    expect(result.externalId).toMatch(/^null-\d+$/);
    expect(log).toHaveBeenCalledWith('[NullAdapter] Would submit ticket:', 'Test');
  });
});
