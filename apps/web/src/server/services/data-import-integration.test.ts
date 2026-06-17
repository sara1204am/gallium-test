import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { parseCsvFile } from './data-import-parser.service';
import { validateRow } from './data-import-validator.service';
import { autoMap } from './data-import-mapper.service';
import { executeBatch } from './data-import-executor.service';
import { deleteRecords } from './data-import-registry.service';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';
import type { RequestContext } from '../http/context';

// Integration suite: exercises the full parse → map → validate → execute →
// rollback flow against a real Postgres test DB. Per `.claude/rules/testing.md`,
// integration tests use a dedicated `DATABASE_URL_TEST` Postgres and are NOT
// part of the fast unit run (which has no database). Skip when that DB is not
// configured so `pnpm test` stays green without a DB; runs in full when
// `DATABASE_URL_TEST` is present.
const HAS_TEST_DB = Boolean(process.env.DATABASE_URL_TEST);
const describeDb = describe.skipIf(!HAS_TEST_DB);

const prisma = new PrismaClient(
  HAS_TEST_DB ? { datasources: { db: { url: process.env.DATABASE_URL_TEST } } } : undefined,
);
let userId: string;
let officeId: string;

const fields: ImportFieldDef[] = [
  { name: 'firstName', label: 'First Name', type: 'string', required: true },
  { name: 'lastName', label: 'Last Name', type: 'string', required: true },
  { name: 'email', label: 'Email', type: 'string' },
];

beforeAll(async () => {
  if (!HAS_TEST_DB) return; // no test DB → suite is skipped; do not touch a DB
  const office = await prisma.office.create({
    data: { code: `int-office-${Date.now()}`, name: 'Integration Office' },
  });
  officeId = office.id;

  const user = await prisma.user.create({
    data: {
      email: `int-user-${Date.now()}@test.com`,
      firstName: 'Integration',
      lastName: 'User',
    },
  });
  userId = user.id;
  await prisma.user_office.create({ data: { userId, officeId } });
});

afterAll(async () => {
  if (!HAS_TEST_DB) return;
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

describeDb('full import flow', () => {
  it('parses CSV, maps columns, validates rows, executes, and rolls back', async () => {
    // 1. Parse (preview)
    const csv = 'first_name,last_name,email\nAlice,Smith,alice-int@t.com\nBob,Jones,bob-int@t.com';
    const parsed = parseCsvFile(Buffer.from(csv, 'utf-8'));
    expect(parsed.total).toBe(2);
    expect(parsed.columns).toEqual(['first_name', 'last_name', 'email']);
    expect(parsed.parseErrors).toHaveLength(0);

    // 2. Map columns (confirm)
    const mapping = autoMap(parsed.columns, fields);
    expect(mapping.firstName).toBe('first_name');
    expect(mapping.lastName).toBe('last_name');
    expect(mapping.email).toBe('email');

    // 3. Validate
    const valCtx = { resolveExisting: async () => null };
    const seen = new Map<string, Set<unknown>>();
    for (const row of parsed.rows) {
      const errors = validateRow(row, mapping, fields, valCtx as any, seen);
      expect(errors).toHaveLength(0);
    }

    // 4. Execute
    const batch = await prisma.data_import_batch.create({
      data: {
        userId, officeId, entityType: 'beneficiary', fileName: 'int-test.csv',
        status: 'MAPPING', mapping, totalRows: parsed.total, updatedAt: Date.now(),
      },
    });
    for (let i = 0; i < parsed.rows.length; i++) {
      await prisma.data_import_row.create({
        data: { batchId: batch.id, rowIndex: i, rawData: parsed.rows[i] as any, status: 'PENDING' },
      });
    }

    const execCtx = {
      prisma,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) },
    } as unknown as RequestContext;

    const execResult = await executeBatch(execCtx, batch.id, userId);
    expect(execResult.imported).toBe(2);
    expect(execResult.failed).toBe(0);
    expect(execResult.status).toBe('DONE');

    // 5. Verify created records
    const beneficiaries = await prisma.beneficiary.findMany({
      where: { email: { in: ['alice-int@t.com', 'bob-int@t.com'] } },
    });
    expect(beneficiaries).toHaveLength(2);
    expect(beneficiaries.map((b) => b.firstName).sort()).toEqual(['Alice', 'Bob']);

    // 6. Rollback: delete created entities
    const entityIds = beneficiaries.map((b) => b.id);
    await deleteRecords('beneficiary', entityIds, { client: prisma });

    const remaining = await prisma.beneficiary.count({
      where: { email: { in: ['alice-int@t.com', 'bob-int@t.com'] } },
    });
    expect(remaining).toBe(0);
  });
});
