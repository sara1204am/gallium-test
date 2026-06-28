// Unit tests for applyDmsOp (REG-004). Driven in isolation with a fake tx so
// create-dropped paths, update, and delete are exercised directly (the happy
// create path is also covered indirectly by five-critical-entities.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as syncRepo from '../repositories/sync.repository';
import type { RequestContext } from '../http/context';
import type { ApplyDeps, SyncOp } from './sync-apply-types';
import type { Prisma } from '@prisma/client';

vi.mock('../repositories/sync.repository', () => ({ recordOp: vi.fn() }));

import {
  applyDmsOp,
  DMS_MODEL,
  DMS_PENDING_UPLOAD,
  DMS_UPLOADED,
} from './sync-dms.service';

const ctx = {} as unknown as RequestContext;
const deps: ApplyDeps = { authorId: 'u1', roles: [], officeIds: ['*'] };

function op(overrides: Partial<SyncOp> = {}): SyncOp {
  return {
    opId: 'op-dms00001',
    entityType: 'dms',
    entityId: 'dms-1',
    kind: 'create',
    fields: {
      beneficiaryId: 'ben-1',
      fileName: 'passport.pdf',
      fileKey: 'k/passport.pdf',
      fileMime: 'application/pdf',
      fileSize: 1024,
    },
    baseVersion: null,
    authorId: 'u1',
    authoredAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeTx() {
  return {
    dms: {
      findUnique: vi.fn(),
      create: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
    },
  };
}

beforeEach(() => {
  vi.mocked(syncRepo.recordOp).mockReset();
  vi.mocked(syncRepo.recordOp).mockResolvedValue(undefined as never);
});

describe('dms constants', () => {
  it('expose the model + parse-status enum values', () => {
    expect(DMS_MODEL).toBe('beneficiary');
    expect(DMS_PENDING_UPLOAD).toBe('PENDING_UPLOAD');
    expect(DMS_UPLOADED).toBe('UPLOADED');
  });
});

describe('applyDmsOp — create', () => {
  it('drops already_applied when the row already exists', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue({ id: 'dms-1' });
    const outcome = await applyDmsOp(ctx, deps, op(), tx as unknown as Prisma.TransactionClient);
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'already_applied' });
    expect(tx.dms.create).not.toHaveBeenCalled();
  });

  it('drops entity_not_found when a required field is missing', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue(null);
    const outcome = await applyDmsOp(
      ctx,
      deps,
      op({ fields: { beneficiaryId: 'ben-1', fileName: 'x.pdf' } }), // no fileKey
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'entity_not_found' });
    expect(tx.dms.create).not.toHaveBeenCalled();
  });

  it('creates a PENDING_UPLOAD row with the polymorphic model/modelId link', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue(null);
    const outcome = await applyDmsOp(ctx, deps, op(), tx as unknown as Prisma.TransactionClient);
    expect(outcome).toMatchObject({ result: 'applied', version: 1, entityId: 'dms-1' });
    const createArg = tx.dms.create.mock.calls[0]?.[0] as {
      data: { model: string; modelId: string; filePath: string; parseStatus: string; userId: string };
    };
    expect(createArg.data).toMatchObject({
      model: 'beneficiary',
      modelId: 'ben-1',
      filePath: 'k/passport.pdf',
      parseStatus: DMS_PENDING_UPLOAD,
      userId: 'u1',
    });
  });

  it('coerces a null fileSize to null (not NaN)', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue(null);
    await applyDmsOp(
      ctx,
      deps,
      op({ fields: { beneficiaryId: 'ben-1', fileName: 'x.pdf', fileKey: 'k', fileSize: null } }),
      tx as unknown as Prisma.TransactionClient,
    );
    const createArg = tx.dms.create.mock.calls[0]?.[0] as { data: { fileSize: unknown } };
    expect(createArg.data.fileSize).toBeNull();
  });
});

describe('applyDmsOp — update', () => {
  it('drops not_found when the row is missing or soft-deleted', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue({ id: 'dms-1', softDelete: true });
    const outcome = await applyDmsOp(
      ctx,
      deps,
      op({ kind: 'update', fields: { fileName: 'new.pdf' } }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'not_found' });
    expect(tx.dms.update).not.toHaveBeenCalled();
  });

  it('updates fileName (mirrored to name), fileMime and parseStatus', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue({ id: 'dms-1', softDelete: false });
    const outcome = await applyDmsOp(
      ctx,
      deps,
      op({ kind: 'update', fields: { fileName: 'new.pdf', fileMime: 'text/plain', parseStatus: DMS_UPLOADED } }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'applied', version: 1 });
    const updateArg = tx.dms.update.mock.calls[0]?.[0] as {
      data: { fileName: string; name: string; fileMime: string; parseStatus: string };
    };
    expect(updateArg.data).toMatchObject({
      fileName: 'new.pdf',
      name: 'new.pdf',
      fileMime: 'text/plain',
      parseStatus: DMS_UPLOADED,
    });
  });
});

describe('applyDmsOp — delete', () => {
  it('drops not_found when the row is missing', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue(null);
    const outcome = await applyDmsOp(
      ctx,
      deps,
      op({ kind: 'delete' }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'not_found' });
    expect(tx.dms.update).not.toHaveBeenCalled();
  });

  it('soft-deletes (sets softDelete=true) when the row exists', async () => {
    const tx = makeTx();
    tx.dms.findUnique.mockResolvedValue({ id: 'dms-1' });
    const outcome = await applyDmsOp(
      ctx,
      deps,
      op({ kind: 'delete' }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'applied', entityId: 'dms-1' });
    expect(tx.dms.update).toHaveBeenCalledWith({ where: { id: 'dms-1' }, data: { softDelete: true } });
  });
});
