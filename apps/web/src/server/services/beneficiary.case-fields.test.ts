/**
 * TDD: case fields (caseType / assignedWorkerId / referralDate) are forwarded
 * by createBeneficiaryService through to the repository call.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks (must precede dynamic imports) ──────────────────────────────────────

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({
  resolveOfficeScope: vi.fn(),
  narrowOfficeScope: vi.fn((_scope: unknown, id: unknown) => id),
}));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/beneficiary.repository', () => ({
  checkEmailExists: vi.fn(),
  checkUsernameExists: vi.fn(),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
  findBeneficiaryById: vi.fn(),
  listBeneficiaries: vi.fn(),
  restoreBeneficiary: vi.fn(),
}));
vi.mock('./case-code', () => ({
  allocateCaseCode: vi.fn(),
}));
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn(),
}));
vi.mock('./beneficiary-status.service', () => ({
  setBeneficiaryStatus: vi.fn().mockResolvedValue({}),
}));
vi.mock('../queues/embed-beneficiary.queue', () => ({
  embedBeneficiaryQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../env', () => ({ env: { QUEUE_EMBED_BENEFICIARY_ENABLED: false } }));

// ── Dynamic imports (after mocks are registered) ──────────────────────────────

import * as acl from '../auth/acl';
import * as repo from '../repositories/beneficiary.repository';
import { allocateCaseCode } from './case-code';
import { createBeneficiaryService } from './beneficiary.service';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const txClient = {} as never;

function makeCtx() {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient)),
    },
    prismaReplica: null,
    redis: {} as never,
    qc: {
      key: vi.fn((m: string) => `qc:${m}`),
      wrap: vi.fn((_k: string, _ttl: number, fn: () => Promise<unknown>) => fn()),
      invalidate: vi.fn().mockResolvedValue(undefined),
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'staff@test.com', roles: ['admin'], officeIds: [] },
  } as never;
}

const fakeRow = {
  id: 'b1',
  firstName: 'Ana',
  lastName: 'Ruiz',
  email: 'ana@test.com',
  username: 'ana',
  status: 'active',
  softDelete: false,
  caseCode: 'FOC-TST-0001',
  caseStatus: 'open',
  caseType: 'foster_care',
  assignedWorkerId: 'wkr1',
  referralDate: new Date('2026-01-15'),
  createdAt: new Date(),
  officeId: null,
  office: null,
  genderCt: null,
  gradeLevel: null,
  cityCt: null,
  teacherCt: null,
  birthDate: null,
  photo: null,
  objectField: null,
  maritalStatusCt: null,
  educationLevelCt: null,
  addressCountryCt: null,
  tags: [],
  profilePhotoDmsId: null,
} as import('../repositories/beneficiary.repository').BeneficiaryRow;

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  vi.mocked(repo.checkEmailExists).mockReset().mockResolvedValue(false);
  vi.mocked(repo.checkUsernameExists).mockReset().mockResolvedValue(false);
  vi.mocked(repo.createBeneficiary).mockReset().mockResolvedValue(fakeRow);
  vi.mocked(allocateCaseCode).mockReset().mockResolvedValue('FOC-TST-0001');
});

describe('createBeneficiaryService — case fields', () => {
  it('forwards caseType, assignedWorkerId, and referralDate (as Date) to the repository', async () => {
    const ctx = makeCtx();

    await createBeneficiaryService(ctx, {
      firstName: 'Ana',
      lastName: 'Ruiz',
      email: 'ana@test.com',
      username: 'ana',
      password: 'Admin123!',
      caseType: 'foster_care',
      assignedWorkerId: 'wkr1',
      referralDate: '2026-01-15',
    });

    expect(repo.createBeneficiary).toHaveBeenCalledOnce();

    const [calledTx, calledData] = vi.mocked(repo.createBeneficiary).mock.calls[0]!;

    // The transaction client must be forwarded, not prisma itself.
    expect(calledTx).toBe(txClient);

    // Case fields must be present and correctly typed.
    expect(calledData).toMatchObject({
      caseType: 'foster_care',
      assignedWorkerId: 'wkr1',
    });

    // referralDate must be a Date instance (string → Date conversion).
    expect(calledData.referralDate).toBeInstanceOf(Date);
    expect((calledData.referralDate as Date).toISOString().slice(0, 10)).toBe('2026-01-15');
  });

  it('sets assignedWorkerId to null when not provided', async () => {
    const ctx = makeCtx();

    await createBeneficiaryService(ctx, {
      firstName: 'Bob',
      lastName: 'Smith',
      email: 'bob@test.com',
      username: 'bob',
      password: 'Admin123!',
    });

    const [, calledData] = vi.mocked(repo.createBeneficiary).mock.calls[0]!;
    expect(calledData.assignedWorkerId).toBeNull();
  });

  it('sets referralDate to null when not provided', async () => {
    const ctx = makeCtx();

    await createBeneficiaryService(ctx, {
      firstName: 'Bob',
      lastName: 'Smith',
      email: 'bob@test.com',
      username: 'bob',
      password: 'Admin123!',
    });

    const [, calledData] = vi.mocked(repo.createBeneficiary).mock.calls[0]!;
    expect(calledData.referralDate).toBeNull();
  });
});
