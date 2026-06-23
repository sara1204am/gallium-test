import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

vi.mock('../queues/notification.queue', () => ({
  notificationQueue: { add: vi.fn() },
}));
vi.mock('../auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(false) }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn().mockResolvedValue([]) }));
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue({ id: 'b1', officeId: 'o1' }),
}));

import {
  assignForm,
  listAssignableForms,
  listAssignmentsForBeneficiary,
  markCompleted,
  deleteAssignment,
} from './beneficiary-form.service';
import { NotFoundError } from '../http/errors';
import { notificationQueue } from '../queues/notification.queue';

const prisma = {
  form_definition: { findUnique: vi.fn(), findMany: vi.fn() },
  beneficiary_form_assignment: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: prisma as unknown as PrismaClient,
  prismaReplica: {} as never,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

beforeEach(() => {
  vi.mocked(prisma.form_definition.findUnique).mockReset();
  vi.mocked(prisma.form_definition.findMany).mockReset();
  vi.mocked(prisma.beneficiary_form_assignment.create).mockReset();
  vi.mocked(prisma.beneficiary_form_assignment.findMany).mockReset();
  vi.mocked(prisma.beneficiary_form_assignment.findUnique).mockReset();
  vi.mocked(prisma.beneficiary_form_assignment.update).mockReset();
  vi.mocked(prisma.beneficiary_form_assignment.delete).mockReset();
  vi.mocked(notificationQueue.add).mockReset();
});

// ─── assignForm ───────────────────────────────────────────────────────────────

describe('beneficiary-form.service — assignForm', () => {
  it('throws NotFoundError when the form is missing / not published', async () => {
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue(null as never);
    await expect(
      assignForm(ctx, 'u1', { beneficiaryId: 'b1', formDefinitionId: 'fd1' }),
    ).rejects.toBeInstanceOf(NotFoundError);

    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({
      id: 'fd1', name: 'F', slug: 'f', status: 'draft', softDelete: false,
    } as never);
    await expect(
      assignForm(ctx, 'u1', { beneficiaryId: 'b1', formDefinitionId: 'fd1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates a pending assignment and enqueues a notification', async () => {
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({
      id: 'fd1', name: 'Intake', slug: 'intake', status: 'active', softDelete: false,
      approvalRequired: false, approverRoles: null,
    } as never);
    vi.mocked(prisma.beneficiary_form_assignment.create).mockResolvedValue({
      id: 'a1',
      beneficiaryId: 'b1',
      formDefinitionId: 'fd1',
      assignedAt: new Date('2026-01-01'),
      dueAt: null,
      completedAt: null,
      status: 'pending',
      note: null,
      formStatus: null,
      approvalRequired: false,
      approverRoles: null,
    } as never);

    const row = await assignForm(ctx, 'u1', { beneficiaryId: 'b1', formDefinitionId: 'fd1' });

    expect(row).toMatchObject({ id: 'a1', status: 'pending', formName: 'Intake', formSlug: 'intake' });
    expect(notificationQueue.add).toHaveBeenCalledOnce();
  });

  it('swallows notification enqueue failures', async () => {
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({
      id: 'fd1', name: 'Intake', slug: 'intake', status: 'active', softDelete: false,
      approvalRequired: false, approverRoles: null,
    } as never);
    vi.mocked(prisma.beneficiary_form_assignment.create).mockResolvedValue({
      id: 'a1', beneficiaryId: 'b1', formDefinitionId: 'fd1', assignedAt: new Date(),
      dueAt: null, completedAt: null, status: 'pending', note: null,
      formStatus: null, approvalRequired: false, approverRoles: null,
    } as never);
    vi.mocked(notificationQueue.add).mockRejectedValue(new Error('redis down'));

    await expect(
      assignForm(ctx, 'u1', { beneficiaryId: 'b1', formDefinitionId: 'fd1' }),
    ).resolves.toMatchObject({ id: 'a1' });
  });
});

// ─── listAssignmentsForBeneficiary ────────────────────────────────────────────

describe('beneficiary-form.service — listAssignmentsForBeneficiary', () => {
  it('maps assignment rows to DTOs', async () => {
    vi.mocked(prisma.beneficiary_form_assignment.findMany).mockResolvedValue([
      {
        id: 'a1', beneficiaryId: 'b1', formDefinitionId: 'fd1',
        assignedAt: new Date('2026-01-01'), dueAt: null, completedAt: null,
        status: 'pending', note: null,
        formStatus: null, approvalRequired: false, approverRoles: [],
        approvedBy: null, approvedAt: null, rejectionReason: null,
        formDefinition: { name: 'Intake', slug: 'intake' },
        approver: null,
        beneficiary: { officeId: 'o1' },
      },
    ] as never);

    const rows = await listAssignmentsForBeneficiary(ctx, 'b1');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'a1', formName: 'Intake', formSlug: 'intake' });
  });
});

// ─── listAssignableForms ──────────────────────────────────────────────────────

describe('beneficiary-form.service — listAssignableForms', () => {
  it('returns published forms', async () => {
    vi.mocked(prisma.form_definition.findMany).mockResolvedValue([
      { id: 'fd1', slug: 'f', name: 'F', version: 2 },
    ] as never);

    const rows = await listAssignableForms(ctx);

    expect(rows).toEqual([{ id: 'fd1', slug: 'f', name: 'F', version: 2 }]);
  });
});

// ─── markCompleted / deleteAssignment ─────────────────────────────────────────

describe('beneficiary-form.service — markCompleted', () => {
  it('throws NotFoundError when the assignment is missing', async () => {
    vi.mocked(prisma.beneficiary_form_assignment.findUnique).mockResolvedValue(null as never);
    await expect(markCompleted(ctx, 'a1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updates status to completed', async () => {
    vi.mocked(prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({ id: 'a1' } as never);
    vi.mocked(prisma.beneficiary_form_assignment.update).mockResolvedValue({} as never);

    await markCompleted(ctx, 'a1');

    expect(prisma.beneficiary_form_assignment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'a1' }, data: expect.objectContaining({ status: 'completed' }) }),
    );
  });
});

describe('beneficiary-form.service — deleteAssignment', () => {
  it('throws NotFoundError when the assignment is missing', async () => {
    vi.mocked(prisma.beneficiary_form_assignment.findUnique).mockResolvedValue(null as never);
    await expect(deleteAssignment(ctx, 'a1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deletes the assignment', async () => {
    vi.mocked(prisma.beneficiary_form_assignment.findUnique).mockResolvedValue({ id: 'a1' } as never);
    vi.mocked(prisma.beneficiary_form_assignment.delete).mockResolvedValue({} as never);

    await deleteAssignment(ctx, 'a1');

    expect(prisma.beneficiary_form_assignment.delete).toHaveBeenCalledWith({ where: { id: 'a1' } });
  });
});
