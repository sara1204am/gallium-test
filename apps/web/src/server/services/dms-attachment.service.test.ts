// REG-004 — dms upload reconciliation. A PENDING_UPLOAD row whose object now
// exists in MinIO transitions to UPLOADED; one that does not stays pending.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { RequestContext } from '../http/context';
import { reconcilePendingDmsUploads } from './dms-attachment.service';
import { storage } from '../storage/storage';

vi.mock('../storage/storage', () => ({
  storage: { exists: vi.fn() },
}));

const existsMock = storage.exists as unknown as ReturnType<typeof vi.fn>;

function makeCtx(rows: Array<{ id: string; filePath: string | null }>) {
  const update = vi.fn().mockResolvedValue({});
  const prisma = {
    dms: {
      findMany: vi.fn().mockResolvedValue(rows),
      update,
    },
  };
  const logger = { warn: vi.fn() };
  return { ctx: { prisma, logger } as unknown as RequestContext, update };
}

describe('REG-004 reconcilePendingDmsUploads', () => {
  beforeEach(() => existsMock.mockReset());

  it('flips a pending row to UPLOADED once its object lands in storage', async () => {
    const { ctx, update } = makeCtx([{ id: 'dms-1', filePath: 'k/dms-1' }]);
    existsMock.mockResolvedValue(true);
    const result = await reconcilePendingDmsUploads(ctx);
    expect(result).toMatchObject({ scanned: 1, uploaded: 1, stillPending: 0 });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'dms-1' },
      data: { parseStatus: 'UPLOADED', scanStatus: 'PENDING' },
    });
  });

  it('leaves a row pending when its object is not yet in storage', async () => {
    const { ctx, update } = makeCtx([{ id: 'dms-1', filePath: 'k/dms-1' }]);
    existsMock.mockResolvedValue(false);
    const result = await reconcilePendingDmsUploads(ctx);
    expect(result).toMatchObject({ scanned: 1, uploaded: 0, stillPending: 1 });
    expect(update).not.toHaveBeenCalled();
  });
});
