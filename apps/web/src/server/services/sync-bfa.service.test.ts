// Unit tests for applyBFAOp (REG-003). Called in isolation with a fake tx so
// every kind (create/update/delete) + dropped branch is exercised directly,
// bypassing the applyOp orchestration covered by five-critical-entities.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as syncRepo from '../repositories/sync.repository';
import type { RequestContext } from '../http/context';
import type { ApplyDeps, SyncOp } from './sync-apply-types';
import type { Prisma } from '@prisma/client';

vi.mock('../repositories/sync.repository', () => ({ recordOp: vi.fn() }));

import { applyBFAOp } from './sync-bfa.service';

const ctx = {} as unknown as RequestContext;
const deps: ApplyDeps = { authorId: 'u1', roles: [], officeIds: ['*'] };

function op(overrides: Partial<SyncOp> = {}): SyncOp {
  return {
    opId: 'op-bfa00001',
    entityType: 'beneficiaryFormAssignment',
    entityId: 'bfa-1',
    kind: 'create',
    fields: { beneficiaryId: 'ben-1', formDefinitionId: 'fd-1', status: 'pending' },
    baseVersion: null,
    authorId: 'u1',
    authoredAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeTx() {
  return {
    beneficiary_form_assignment: {
      findUnique: vi.fn(),
      create: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
    },
  };
}

beforeEach(() => {
  vi.mocked(syncRepo.recordOp).mockReset();
  vi.mocked(syncRepo.recordOp).mockResolvedValue(undefined as never);
});

describe('applyBFAOp — create', () => {
  it('drops with already_applied when the row already exists', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue({ id: 'bfa-1' });
    const outcome = await applyBFAOp(ctx, deps, op(), tx as unknown as Prisma.TransactionClient);
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'already_applied' });
    expect(tx.beneficiary_form_assignment.create).not.toHaveBeenCalled();
  });

  it('drops with entity_not_found when beneficiaryId/formDefinitionId missing', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue(null);
    const outcome = await applyBFAOp(
      ctx,
      deps,
      op({ fields: { status: 'pending' } }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'entity_not_found' });
    expect(tx.beneficiary_form_assignment.create).not.toHaveBeenCalled();
  });

  it('creates the assignment (default status pending) and records applied', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue(null);
    const outcome = await applyBFAOp(
      ctx,
      deps,
      op({ fields: { beneficiaryId: 'ben-1', formDefinitionId: 'fd-1' } }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'applied', version: 1, entityId: 'bfa-1' });
    const createArg = tx.beneficiary_form_assignment.create.mock.calls[0]?.[0] as { data: { status: string; assignedBy: string } };
    expect(createArg.data.status).toBe('pending');
    expect(createArg.data.assignedBy).toBe('u1');
  });

  it('honours an explicit assignedAt on create', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue(null);
    await applyBFAOp(
      ctx,
      deps,
      op({ fields: { beneficiaryId: 'ben-1', formDefinitionId: 'fd-1', assignedAt: '2026-01-01T00:00:00.000Z' } }),
      tx as unknown as Prisma.TransactionClient,
    );
    const createArg = tx.beneficiary_form_assignment.create.mock.calls[0]?.[0] as { data: { assignedAt?: Date } };
    expect(createArg.data.assignedAt).toBeInstanceOf(Date);
  });
});

describe('applyBFAOp — update', () => {
  it('drops not_found when the row is missing', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue(null);
    const outcome = await applyBFAOp(
      ctx,
      deps,
      op({ kind: 'update' }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'not_found' });
    expect(tx.beneficiary_form_assignment.update).not.toHaveBeenCalled();
  });

  it('updates the status and stamps completedAt when status=completed', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue({ id: 'bfa-1' });
    const outcome = await applyBFAOp(
      ctx,
      deps,
      op({ kind: 'update', fields: { status: 'completed' } }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'applied', version: 1 });
    const updateArg = tx.beneficiary_form_assignment.update.mock.calls[0]?.[0] as { data: { status?: string; completedAt?: Date } };
    expect(updateArg.data.status).toBe('completed');
    expect(updateArg.data.completedAt).toBeInstanceOf(Date);
  });

  it('updates without completedAt for a non-completed status', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue({ id: 'bfa-1' });
    await applyBFAOp(
      ctx,
      deps,
      op({ kind: 'update', fields: { status: 'in_progress' } }),
      tx as unknown as Prisma.TransactionClient,
    );
    const updateArg = tx.beneficiary_form_assignment.update.mock.calls[0]?.[0] as { data: { completedAt?: Date } };
    expect(updateArg.data.completedAt).toBeUndefined();
  });
});

describe('applyBFAOp — delete', () => {
  it('drops not_found when the row is missing', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue(null);
    const outcome = await applyBFAOp(
      ctx,
      deps,
      op({ kind: 'delete' }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'not_found' });
    expect(tx.beneficiary_form_assignment.delete).not.toHaveBeenCalled();
  });

  it('hard-deletes the assignment when it exists', async () => {
    const tx = makeTx();
    tx.beneficiary_form_assignment.findUnique.mockResolvedValue({ id: 'bfa-1' });
    const outcome = await applyBFAOp(
      ctx,
      deps,
      op({ kind: 'delete' }),
      tx as unknown as Prisma.TransactionClient,
    );
    expect(outcome).toMatchObject({ result: 'applied', entityId: 'bfa-1' });
    expect(tx.beneficiary_form_assignment.delete).toHaveBeenCalledWith({ where: { id: 'bfa-1' } });
  });
});
