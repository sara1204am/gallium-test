import { beforeEach, describe, expect, it, vi } from 'vitest';

// The module reads `@/server/prisma` at import time only for the `defaultPrisma`
// fallback; every test passes an explicit `client`, so a trivial stub suffices.
vi.mock('@/server/prisma', () => ({ prisma: {} }));

import {
  findExistingRecord,
  createRecord,
  upsertRecord,
  deleteRecords,
  snapshotVersion,
} from './data-import-registry.service';
import type { PrismaClient } from '@prisma/client';

function makeModel() {
  return {
    findUnique: vi.fn().mockResolvedValue({ id: 'rec-1' }),
    create: vi.fn().mockResolvedValue({ id: 'rec-1' }),
    upsert: vi.fn().mockResolvedValue({ id: 'rec-1' }),
    deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
    update: vi.fn().mockResolvedValue({ id: 'rec-1' }),
  };
}

let beneficiary: ReturnType<typeof makeModel>;
let auditCreate: ReturnType<typeof vi.fn>;
let versionCreate: ReturnType<typeof vi.fn>;
let client: PrismaClient;

beforeEach(() => {
  beneficiary = makeModel();
  auditCreate = vi.fn().mockResolvedValue({});
  versionCreate = vi.fn().mockResolvedValue({});
  client = {
    beneficiary,
    entity_audit_log: { create: auditCreate },
    entity_version_log: { create: versionCreate },
  } as unknown as PrismaClient;
});

describe('resolveModel (via public fns)', () => {
  it('throws for an unknown entity type', async () => {
    await expect(createRecord('nope', {}, { client })).rejects.toThrow('Unknown entity type: nope');
  });

  it('throws when the resolved model lacks findUnique', async () => {
    const bad = { beneficiary: {} } as unknown as PrismaClient;
    await expect(createRecord('beneficiary', {}, { client: bad })).rejects.toThrow(
      'Unknown entity type: beneficiary',
    );
  });
});

describe('findExistingRecord', () => {
  it('queries by the given field/value', async () => {
    const res = await findExistingRecord('beneficiary', 'email', 'a@b.com', { client });
    expect(res).toEqual({ id: 'rec-1' });
    expect(beneficiary.findUnique).toHaveBeenCalledWith({ where: { email: 'a@b.com' } });
  });
});

describe('createRecord', () => {
  it('creates without an audit row when no importBatchId', async () => {
    await createRecord('beneficiary', { firstName: 'Ana' }, { client });
    expect(beneficiary.create).toHaveBeenCalledWith({ data: { firstName: 'Ana' } });
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('writes an audit row when importBatchId is set', async () => {
    await createRecord('beneficiary', {}, { client, importBatchId: 'batch-1', actorId: 'u1' });
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        model: 'beneficiary',
        entityId: 'rec-1',
        operation: 'create',
        userId: 'u1',
        importBatchId: 'batch-1',
      }),
    });
  });

  it('does not fail the create when the audit write rejects', async () => {
    auditCreate.mockRejectedValue(new Error('audit down'));
    await expect(
      createRecord('beneficiary', {}, { client, importBatchId: 'batch-1' }),
    ).resolves.toEqual({ id: 'rec-1' });
  });

  it('defaults actorId to null', async () => {
    await createRecord('beneficiary', {}, { client, importBatchId: 'b' });
    expect(auditCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: null }) });
  });
});

describe('upsertRecord', () => {
  it('upserts with create+update both set to data', async () => {
    await upsertRecord('beneficiary', { id: 'x' }, { firstName: 'Ana' }, { client });
    expect(beneficiary.upsert).toHaveBeenCalledWith({
      where: { id: 'x' },
      create: { firstName: 'Ana' },
      update: { firstName: 'Ana' },
    });
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('audits with operation=upsert when importBatchId is set', async () => {
    await upsertRecord('beneficiary', { id: 'x' }, {}, { client, importBatchId: 'b' });
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ operation: 'upsert', importBatchId: 'b' }),
    });
  });
});

describe('deleteRecords', () => {
  it('short-circuits to count 0 for an empty id list', async () => {
    const res = await deleteRecords('beneficiary', [], { client });
    expect(res).toEqual({ count: 0 });
    expect(beneficiary.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes the ids and returns the count', async () => {
    const res = await deleteRecords('beneficiary', ['a', 'b'], { client });
    expect(res).toEqual({ count: 2 });
    expect(beneficiary.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b'] } } });
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('writes one audit row per id when importBatchId is set', async () => {
    await deleteRecords('beneficiary', ['a', 'b'], { client, importBatchId: 'b1' });
    expect(auditCreate).toHaveBeenCalledTimes(2);
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ operation: 'delete', entityId: 'a', importBatchId: 'b1' }),
    });
  });
});

describe('snapshotVersion', () => {
  it('writes a version-log row', async () => {
    await snapshotVersion(client, 'beneficiary', 'rec-1', 3, { foo: 'bar' }, 'b1');
    expect(versionCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        entityType: 'beneficiary',
        entityId: 'rec-1',
        version: 3,
        snapshot: { foo: 'bar' },
        importBatchId: 'b1',
      }),
    });
  });

  it('defaults importBatchId to null and swallows write errors', async () => {
    versionCreate.mockRejectedValue(new Error('boom'));
    await expect(snapshotVersion(client, 'beneficiary', 'rec-1', 1, {})).resolves.toBeUndefined();
  });
});
