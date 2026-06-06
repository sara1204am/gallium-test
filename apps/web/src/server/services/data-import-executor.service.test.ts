import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { executeBatch } from './data-import-executor.service';
import type { RequestContext } from '../http/context';

const prisma = new PrismaClient();
let userId: string;
let officeId: string;

beforeAll(async () => {
  const office = await prisma.office.create({
    data: { code: `test-exec-${Date.now()}`, name: 'Test Exec' },
  });
  officeId = office.id;

  const user = await prisma.user.create({
    data: {
      email: `exec-main-${Date.now()}@test.com`,
      firstName: 'Exec',
      lastName: 'Main',
    },
  });
  userId = user.id;
  await prisma.user_office.create({ data: { userId, officeId } });
});

afterAll(async () => {
  await prisma.entity_version_log.deleteMany({ where: { importBatchId: { startsWith: 'batch-' } } });
  await prisma.entity_audit_log.deleteMany({ where: { userId } });
  await prisma.data_import_row.deleteMany({ where: { batch: { userId } } });
  await prisma.data_import_batch.deleteMany({ where: { userId } });
  await prisma.beneficiary.deleteMany({ where: { officeId } });
  await prisma.user_office.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } });
  await prisma.office.delete({ where: { id: officeId } });
  await prisma.$disconnect();
});

async function createBatch(
  entityType: string,
  rows: Array<Record<string, string>>,
  opts: {
    upsertKey?: string;
    duplicateStrategy?: string;
    mapping?: Record<string, string>;
  } = {},
) {
  const batch = await prisma.data_import_batch.create({
    data: {
      userId,
      officeId,
      entityType,
      fileName: 'test.csv',
      status: 'MAPPING',
      mapping: opts.mapping ?? {},
      upsertKey: opts.upsertKey ?? null,
      duplicateStrategy: opts.duplicateStrategy ?? 'skip',
      totalRows: rows.length,
      updatedAt: Date.now(),
    },
  });
  for (let i = 0; i < rows.length; i++) {
    await prisma.data_import_row.create({
      data: {
        batchId: batch.id,
        rowIndex: i,
        rawData: rows[i] as any,
        status: 'PENDING',
      },
    });
  }
  return batch;
}

const mkCtx = () =>
  ({
    prisma,
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
    },
  }) as unknown as RequestContext;

describe('CREATE path', () => {
  it('creates 3 beneficiary records and writes audit log', async () => {
    const emails = [`alice-cr-${Date.now()}@t.com`, `bob-cr-${Date.now()}@t.com`, `carol-cr-${Date.now()}@t.com`];
    const mapping = { firstName: 'first_name', lastName: 'last_name', email: 'email' };
    const batch = await createBatch(
      'beneficiary',
      [
        { first_name: 'Alice', last_name: 'Smith', email: emails[0]! },
        { first_name: 'Bob', last_name: 'Jones', email: emails[1]! },
        { first_name: 'Carol', last_name: 'White', email: emails[2]! },
      ],
      { mapping },
    );

    const result = await executeBatch(mkCtx(), batch.id, userId);
    expect(result.imported).toBe(3);
    expect(result.failed).toBe(0);
    expect(result.status).toBe('DONE');

    const beneficiaries = await prisma.beneficiary.findMany({
      where: { email: { in: emails } },
    });
    expect(beneficiaries).toHaveLength(3);
    expect(beneficiaries.map((b) => b.firstName).sort()).toEqual(['Alice', 'Bob', 'Carol']);

    const auditCount = await prisma.entity_audit_log.count({
      where: { model: 'beneficiary', userId, operation: 'create' },
    });
    expect(auditCount).toBeGreaterThanOrEqual(3);
  });
});

describe('UPDATE path', () => {
  it('creates entity_version_log snapshot when upserting a record', async () => {
    const officeCode = `update-office-${Date.now()}`;
    const existing = await prisma.office.create({
      data: { code: officeCode, name: 'Old Name' },
    });

    const mapping = { code: 'code_col', name: 'name_col' };
    const batch = await createBatch(
      'office',
      [{ code_col: officeCode, name_col: 'Updated Name' }],
      { mapping, upsertKey: 'code', duplicateStrategy: 'overwrite' },
    );

    const result = await executeBatch(mkCtx(), batch.id, userId);
    expect(result.updated).toBe(1);

    const versions = await prisma.entity_version_log.findMany({
      where: { entityType: 'office', entityId: existing.id },
    });
    expect(versions.length).toBeGreaterThanOrEqual(1);
    expect(versions[0]?.snapshot).toHaveProperty('name', 'Updated Name');

    await prisma.entity_version_log.deleteMany({ where: { entityType: 'office', entityId: existing.id } });
    await prisma.office.delete({ where: { id: existing.id } });
  });
});
